/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Transactional Financial Ledger Repository (FND-02, FND-05, FND-06)
 * Uses Drizzle ORM transactions, integer minor-unit fixed-point arithmetic (10^-4),
 * idempotency payload hash enforcement, and atomic audit logging.
 */

import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  journalLines,
  ledgerEntries,
  toMinorUnits,
  users,
  validateJournalBalance,
} from './schema.ts';
import { getOrCreateUser } from './users.ts';
import { appendAuditRecordWithExecutor } from './auditRepository.ts';

export class LedgerValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerValidationError';
  }
}

export class LedgerConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerConflictError';
  }
}

export class LedgerNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerNotFoundError';
  }
}

export interface SubmitLedgerEntryInput {
  entryNumber: string;
  description: string;
  currency: string;
  idempotencyKey: string;
  lines: Array<{
    accountNumber: string;
    debit: number;
    credit: number;
  }>;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function canonicalPayloadForEntry(tenantId: string, input: SubmitLedgerEntryInput): string {
  return JSON.stringify({
    tenantId,
    entryNumber: input.entryNumber.trim(),
    description: input.description.trim(),
    currency: (input.currency || 'USD').toUpperCase(),
    lines: input.lines.map(l => ({
      accountNumber: l.accountNumber.trim(),
      debitMinor: toMinorUnits(l.debit),
      creditMinor: toMinorUnits(l.credit),
    })),
  });
}

export async function listUserLedgerEntries(uid: string) {
  try {
    const entries = await db
      .select({
        id: ledgerEntries.id,
        tenantId: ledgerEntries.tenantId,
        entryNumber: ledgerEntries.entryNumber,
        description: ledgerEntries.description,
        currency: ledgerEntries.currency,
        status: ledgerEntries.status,
        actorId: ledgerEntries.actorId,
        approvedBy: ledgerEntries.approvedBy,
        postedAt: ledgerEntries.postedAt,
        reversedByEntryId: ledgerEntries.reversedByEntryId,
        reversalReason: ledgerEntries.reversalReason,
        idempotencyKey: ledgerEntries.idempotencyKey,
        payloadHash: ledgerEntries.payloadHash,
        entryHash: ledgerEntries.entryHash,
        createdAt: ledgerEntries.createdAt,
      })
      .from(ledgerEntries)
      .innerJoin(users, eq(ledgerEntries.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(ledgerEntries.id));

    return entries;
  } catch (error) {
    console.error('Database ledger entries query failed:', error);
    throw new Error('Failed to load ledger entries.', { cause: error });
  }
}

export async function submitLedgerEntryInDb(
  uid: string,
  email: string,
  input: SubmitLedgerEntryInput,
  ipAddress: string
) {
  const currency = (input.currency || 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new LedgerValidationError(`Invalid ISO-4217 currency code: ${input.currency}`);
  }
  if (!input.idempotencyKey || input.idempotencyKey.trim().length < 3) {
    throw new LedgerValidationError('An idempotencyKey (>= 3 characters) is required.');
  }
  if (!input.entryNumber || input.entryNumber.trim().length < 2) {
    throw new LedgerValidationError('An entryNumber is required.');
  }

  const balanceCheck = validateJournalBalance(input.lines);
  if (!balanceCheck.isValid) {
    throw new LedgerValidationError(balanceCheck.error || 'Journal entry is unbalanced.');
  }

  const tenantId = uid;
  const payloadHash = await sha256Hex(canonicalPayloadForEntry(tenantId, input));
  const owner = await getOrCreateUser(uid, email);

  try {
    return await db.transaction(async tx => {
      const existingByKey = await tx
        .select()
        .from(ledgerEntries)
        .where(eq(ledgerEntries.idempotencyKey, `${tenantId}::${input.idempotencyKey.trim()}`));

      if (existingByKey.length > 0) {
        if (existingByKey[0].payloadHash !== payloadHash) {
          throw new LedgerConflictError(
            'Idempotency conflict: payload differs from original submission.'
          );
        }
        return { entry: existingByKey[0], idempotentReplay: true };
      }

      const createdAtIso = new Date().toISOString();
      const entryHash = await sha256Hex(
        `${tenantId}|${input.entryNumber.trim()}|${payloadHash}|${createdAtIso}`
      );

      const insertedEntries = await tx
        .insert(ledgerEntries)
        .values({
          userId: owner.id,
          tenantId,
          entryNumber: input.entryNumber.trim(),
          description: input.description.trim(),
          currency,
          status: 'pending_approval',
          actorId: uid,
          idempotencyKey: `${tenantId}::${input.idempotencyKey.trim()}`,
          payloadHash,
          entryHash,
        })
        .returning();

      const entry = insertedEntries[0];

      await tx.insert(journalLines).values(
        input.lines.map(l => ({
          journalId: entry.id,
          userId: owner.id,
          tenantId,
          accountNumber: l.accountNumber.trim(),
          debitMinor: toMinorUnits(l.debit),
          creditMinor: toMinorUnits(l.credit),
        }))
      );

      await appendAuditRecordWithExecutor(tx, {
        userId: owner.id,
        trustId: tenantId,
        actorId: uid,
        actorName: email || uid,
        action: 'LEDGER_ENTRY_SUBMITTED',
        ipAddress,
        metadata: {
          journalId: entry.id,
          entryNumber: entry.entryNumber,
          currency: entry.currency,
          totalDebit: balanceCheck.totalDebit,
          payloadHash: entry.payloadHash,
        },
      });

      return { entry, idempotentReplay: false };
    });
  } catch (error) {
    if (error instanceof LedgerConflictError || error instanceof LedgerValidationError) {
      throw error;
    }
    console.error('Database ledger submission failed:', error);
    throw new Error('Failed to submit ledger entry.', { cause: error });
  }
}

export async function approveAndPostLedgerEntryInDb(
  uid: string,
  email: string,
  entryId: number,
  ipAddress: string
) {
  const owner = await getOrCreateUser(uid, email);

  try {
    return await db.transaction(async tx => {
      const rows = await tx
        .select()
        .from(ledgerEntries)
        .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.userId, owner.id)));

      if (rows.length === 0) {
        throw new LedgerNotFoundError('Journal entry not found.');
      }

      const existing = rows[0];
      if (existing.status !== 'pending_approval') {
        throw new LedgerConflictError(
          `Cannot approve journal entry from state "${existing.status}".`
        );
      }

      const lines = await tx
        .select()
        .from(journalLines)
        .where(eq(journalLines.journalId, existing.id));

      const balanceCheck = validateJournalBalance(
        lines.map(l => ({ debit: l.debitMinor / 10000, credit: l.creditMinor / 10000 }))
      );
      if (!balanceCheck.isValid) {
        throw new LedgerValidationError(balanceCheck.error || 'Unbalanced lines detected.');
      }

      const postedAt = new Date();
      const postedHash = await sha256Hex(
        `${existing.id}|${existing.payloadHash}|POSTED|${uid}|${postedAt.toISOString()}`
      );

      const updated = await tx
        .update(ledgerEntries)
        .set({
          status: 'posted',
          approvedBy: uid,
          postedAt,
          entryHash: postedHash,
        })
        .where(eq(ledgerEntries.id, existing.id))
        .returning();

      await appendAuditRecordWithExecutor(tx, {
        userId: owner.id,
        trustId: existing.tenantId,
        actorId: uid,
        actorName: email || uid,
        action: 'LEDGER_ENTRY_POSTED',
        ipAddress,
        metadata: {
          journalId: existing.id,
          entryNumber: existing.entryNumber,
          postedHash,
        },
      });

      return updated[0];
    });
  } catch (error) {
    if (
      error instanceof LedgerNotFoundError ||
      error instanceof LedgerConflictError ||
      error instanceof LedgerValidationError
    ) {
      throw error;
    }
    console.error('Database ledger approval failed:', error);
    throw new Error('Failed to approve ledger entry.', { cause: error });
  }
}

export async function reverseLedgerEntryInDb(
  uid: string,
  email: string,
  entryId: number,
  reason: string,
  ipAddress: string
) {
  if (!reason || reason.trim().length < 5) {
    throw new LedgerValidationError('Reversal requires a documented reason (>= 5 characters).');
  }
  const owner = await getOrCreateUser(uid, email);

  try {
    return await db.transaction(async tx => {
      const rows = await tx
        .select()
        .from(ledgerEntries)
        .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.userId, owner.id)));

      if (rows.length === 0) {
        throw new LedgerNotFoundError('Journal entry not found.');
      }

      const existing = rows[0];
      if (existing.status !== 'posted') {
        throw new LedgerConflictError(
          `Only posted entries can be reversed (current state: ${existing.status}).`
        );
      }

      const originalLines = await tx
        .select()
        .from(journalLines)
        .where(eq(journalLines.journalId, existing.id));

      const postedAt = new Date();
      const reversingHash = await sha256Hex(
        `REV|${existing.id}|${uid}|${postedAt.toISOString()}`
      );

      const reversingRows = await tx
        .insert(ledgerEntries)
        .values({
          userId: owner.id,
          tenantId: existing.tenantId,
          entryNumber: `${existing.entryNumber}-REV`,
          description: `Reversal of ${existing.entryNumber}: ${reason.trim()}`,
          currency: existing.currency,
          status: 'posted',
          actorId: uid,
          approvedBy: uid,
          postedAt,
          idempotencyKey: `rev::${existing.tenantId}::${existing.id}`,
          payloadHash: existing.payloadHash,
          entryHash: reversingHash,
        })
        .returning();

      const reversingEntry = reversingRows[0];

      await tx.insert(journalLines).values(
        originalLines.map(l => ({
          journalId: reversingEntry.id,
          userId: owner.id,
          tenantId: existing.tenantId,
          accountNumber: l.accountNumber,
          debitMinor: l.creditMinor,
          creditMinor: l.debitMinor,
        }))
      );

      const markedOriginal = await tx
        .update(ledgerEntries)
        .set({
          status: 'reversed',
          reversedByEntryId: reversingEntry.id,
          reversalReason: reason.trim(),
        })
        .where(eq(ledgerEntries.id, existing.id))
        .returning();

      await appendAuditRecordWithExecutor(tx, {
        userId: owner.id,
        trustId: existing.tenantId,
        actorId: uid,
        actorName: email || uid,
        action: 'LEDGER_ENTRY_REVERSED',
        ipAddress,
        metadata: {
          originalJournalId: existing.id,
          reversingJournalId: reversingEntry.id,
          reason: reason.trim(),
        },
      });

      return {
        originalEntry: markedOriginal[0],
        reversingEntry,
      };
    });
  } catch (error) {
    if (
      error instanceof LedgerNotFoundError ||
      error instanceof LedgerConflictError ||
      error instanceof LedgerValidationError
    ) {
      throw error;
    }
    console.error('Database ledger reversal failed:', error);
    throw new Error('Failed to reverse ledger entry.', { cause: error });
  }
}
