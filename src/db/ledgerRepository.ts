/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Transactional Financial Ledger Repository (FND-02, FND-05, FND-06)
 * Authoritative PostgreSQL persistence pathway:
 * - Explicit tenantId scoping on every read, write, account check, approval, and reversal
 * - Exact integer minor-unit fixed-point arithmetic (10^-4 scale, MAX_SAFE_MONETARY_AMOUNT)
 * - Transaction advisory locking + composite (tenant_id, idempotency_key) unique index
 * - Frozen-account rejection & atomic append-only audit trail
 */

import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import {
  fromMinorUnits,
  journalLines,
  ledgerAccounts,
  ledgerEntries,
  toMinorUnits,
  validateJournalBalance,
} from './schema.ts';
import { createAuthorityRepository } from './users.ts';
import { appendAuditRecordWithExecutor } from './auditRepository.ts';

export type LedgerDb = PgDatabase<PgQueryResultHKT, typeof schema>;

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

export interface CreateLedgerAccountInput {
  accountNumber: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  currency?: string;
  isControlAccount?: boolean;
  status?: 'active' | 'frozen';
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

const VALID_ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
const VALID_ACCOUNT_STATUSES = ['active', 'frozen'] as const;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: string; cause?: { code?: string } };
  return record.code === '23505' || record.cause?.code === '23505';
}

function canonicalPayloadForEntry(tenantId: string, input: SubmitLedgerEntryInput): string {
  return JSON.stringify({
    tenantId,
    entryNumber: input.entryNumber.trim(),
    description: input.description.trim(),
    currency: (input.currency || 'USD').trim().toUpperCase(),
    lines: input.lines.map(l => ({
      accountNumber: l.accountNumber.trim(),
      debitMinor: toMinorUnits(l.debit),
      creditMinor: toMinorUnits(l.credit),
    })),
  });
}

export function createLedgerRepository(database: LedgerDb = db) {
  const authority = createAuthorityRepository(database);

  async function listLedgerAccountsInDb(tenantId: string) {
    try {
      return await database
        .select({
          id: ledgerAccounts.id,
          tenantId: ledgerAccounts.tenantId,
          accountNumber: ledgerAccounts.accountNumber,
          name: ledgerAccounts.name,
          type: ledgerAccounts.type,
          currency: ledgerAccounts.currency,
          isControlAccount: ledgerAccounts.isControlAccount,
          status: ledgerAccounts.status,
          createdAt: ledgerAccounts.createdAt,
        })
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.tenantId, tenantId))
        .orderBy(desc(ledgerAccounts.id));
    } catch (error) {
      console.error('Database ledger accounts query failed:', error);
      throw new Error('Failed to load ledger accounts.', { cause: error });
    }
  }

  async function createLedgerAccountInDb(
    uid: string,
    email: string,
    tenantId: string,
    input: CreateLedgerAccountInput,
    ipAddress: string
  ) {
    const accountNumber = (input.accountNumber || '').trim();
    const name = (input.name || '').trim();
    const currency = (input.currency || 'USD').trim().toUpperCase();
    const status = input.status ?? 'active';

    if (!accountNumber || accountNumber.length < 2 || accountNumber.length > 32) {
      throw new LedgerValidationError('accountNumber must be 2–32 characters.');
    }
    if (!name || name.length < 2 || name.length > 255) {
      throw new LedgerValidationError('Account name must be 2–255 characters.');
    }
    if (!VALID_ACCOUNT_TYPES.includes(input.type)) {
      throw new LedgerValidationError(`Invalid ledger account type: ${String(input.type)}`);
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new LedgerValidationError(`Invalid ISO-4217 currency code: ${String(input.currency)}`);
    }
    if (!VALID_ACCOUNT_STATUSES.includes(status)) {
      throw new LedgerValidationError(`Invalid account status: ${String(status)}`);
    }

    const owner = await authority.getOrCreateUser(uid, email);

    try {
      return await database.transaction(async tx => {
        const inserted = await tx
          .insert(ledgerAccounts)
          .values({
            userId: owner.id,
            tenantId,
            accountNumber,
            name,
            type: input.type,
            currency,
            isControlAccount: Boolean(input.isControlAccount),
            status,
          })
          .returning();

        const account = inserted[0];

        await appendAuditRecordWithExecutor(tx, {
          userId: owner.id,
          trustId: tenantId,
          actorId: uid,
          actorName: email || uid,
          action: 'LEDGER_ACCOUNT_CREATED',
          ipAddress,
          metadata: {
            accountId: account.id,
            accountNumber: account.accountNumber,
            type: account.type,
            status: account.status,
          },
        });

        return account;
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new LedgerConflictError(
          `Ledger account "${accountNumber}" already exists in tenant "${tenantId}".`
        );
      }
      if (error instanceof LedgerValidationError || error instanceof LedgerConflictError) {
        throw error;
      }
      console.error('Database ledger account creation failed:', error);
      throw new Error('Failed to create ledger account.', { cause: error });
    }
  }

  async function listTenantLedgerEntries(tenantId: string) {
    try {
      return await database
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
        .where(eq(ledgerEntries.tenantId, tenantId))
        .orderBy(desc(ledgerEntries.id));
    } catch (error) {
      console.error('Database ledger entries query failed:', error);
      throw new Error('Failed to load ledger entries.', { cause: error });
    }
  }

  async function getLedgerEntryWithLinesInDb(tenantId: string, entryId: number) {
    const entries = await database
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
      .limit(1);

    if (entries.length === 0) {
      throw new LedgerNotFoundError('Journal entry not found.');
    }

    const lines = await database
      .select()
      .from(journalLines)
      .where(and(eq(journalLines.journalId, entryId), eq(journalLines.tenantId, tenantId)));

    return {
      entry: entries[0],
      lines: lines.map(l => ({
        ...l,
        debit: fromMinorUnits(l.debitMinor),
        credit: fromMinorUnits(l.creditMinor),
      })),
    };
  }

  async function submitLedgerEntryInDb(
    uid: string,
    email: string,
    tenantId: string,
    input: SubmitLedgerEntryInput,
    ipAddress: string
  ) {
    const currency = (input.currency || 'USD').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new LedgerValidationError(`Invalid ISO-4217 currency code: ${input.currency}`);
    }
    const cleanKey = (input.idempotencyKey || '').trim();
    if (cleanKey.length < 3 || cleanKey.length > 128) {
      throw new LedgerValidationError('An idempotencyKey (3–128 characters) is required.');
    }
    if (!input.entryNumber || input.entryNumber.trim().length < 2) {
      throw new LedgerValidationError('An entryNumber is required.');
    }
    if (!Array.isArray(input.lines) || input.lines.length < 2) {
      throw new LedgerValidationError('At least two journal lines are required.');
    }
    for (const line of input.lines) {
      if (!line.accountNumber || line.accountNumber.trim().length < 2) {
        throw new LedgerValidationError('Each journal line must specify a valid accountNumber.');
      }
    }

    let balanceCheck: ReturnType<typeof validateJournalBalance>;
    let payloadHash: string;
    try {
      balanceCheck = validateJournalBalance(input.lines);
      if (!balanceCheck.isValid) {
        throw new LedgerValidationError(balanceCheck.error || 'Journal entry is unbalanced.');
      }
      payloadHash = await sha256Hex(canonicalPayloadForEntry(tenantId, input));
    } catch (error) {
      if (error instanceof LedgerValidationError) throw error;
      throw new LedgerValidationError(
        error instanceof Error ? error.message : 'Invalid monetary amount.'
      );
    }

    const owner = await authority.getOrCreateUser(uid, email);
    const uniqueAccountNumbers = Array.from(
      new Set(input.lines.map(l => l.accountNumber.trim()))
    );

    try {
      return await database.transaction(async tx => {
        const lockKey = `idem:${tenantId}::${cleanKey}`;
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

        const existingByKey = await tx
          .select()
          .from(ledgerEntries)
          .where(
            and(
              eq(ledgerEntries.tenantId, tenantId),
              eq(ledgerEntries.idempotencyKey, cleanKey)
            )
          )
          .limit(1);

        if (existingByKey.length > 0) {
          if (existingByKey[0].payloadHash !== payloadHash) {
            throw new LedgerConflictError(
              'Idempotency conflict: payload differs from original submission.'
            );
          }
          return { entry: existingByKey[0], idempotentReplay: true };
        }

        const registeredAccounts = await tx
          .select()
          .from(ledgerAccounts)
          .where(
            and(
              eq(ledgerAccounts.tenantId, tenantId),
              inArray(ledgerAccounts.accountNumber, uniqueAccountNumbers)
            )
          );

        const frozenAccount = registeredAccounts.find(a => a.status === 'frozen');
        if (frozenAccount) {
          throw new LedgerValidationError(
            `Account "${frozenAccount.accountNumber}" is frozen and cannot accept postings.`
          );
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
            idempotencyKey: cleanKey,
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
      if (isUniqueConstraintError(error)) {
        const existing = await database
          .select()
          .from(ledgerEntries)
          .where(
            and(
              eq(ledgerEntries.tenantId, tenantId),
              eq(ledgerEntries.idempotencyKey, cleanKey)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          if (existing[0].payloadHash !== payloadHash) {
            throw new LedgerConflictError(
              'Idempotency conflict: payload differs from original submission.'
            );
          }
          return { entry: existing[0], idempotentReplay: true };
        }
      }
      if (error instanceof LedgerConflictError || error instanceof LedgerValidationError) {
        throw error;
      }
      console.error('Database ledger submission failed:', error);
      throw new Error('Failed to submit ledger entry.', { cause: error });
    }
  }

  async function approveAndPostLedgerEntryInDb(
    uid: string,
    email: string,
    tenantId: string,
    entryId: number,
    ipAddress: string
  ) {
    const owner = await authority.getOrCreateUser(uid, email);

    try {
      return await database.transaction(async tx => {
        const lockKey = `entry:${tenantId}:${entryId}`;
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

        const rows = await tx
          .select()
          .from(ledgerEntries)
          .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
          .limit(1);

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
          .where(and(eq(journalLines.journalId, existing.id), eq(journalLines.tenantId, tenantId)));

        const accountNumbers = Array.from(new Set(lines.map(l => l.accountNumber)));
        if (accountNumbers.length > 0) {
          const registeredAccounts = await tx
            .select()
            .from(ledgerAccounts)
            .where(
              and(
                eq(ledgerAccounts.tenantId, tenantId),
                inArray(ledgerAccounts.accountNumber, accountNumbers)
              )
            );
          const frozen = registeredAccounts.find(a => a.status === 'frozen');
          if (frozen) {
            throw new LedgerValidationError(
              `Cannot post entry: account "${frozen.accountNumber}" is frozen.`
            );
          }
        }

        const balanceCheck = validateJournalBalance(
          lines.map(l => ({
            debit: fromMinorUnits(l.debitMinor),
            credit: fromMinorUnits(l.creditMinor),
          }))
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
          .where(
            and(
              eq(ledgerEntries.id, existing.id),
              eq(ledgerEntries.tenantId, tenantId),
              eq(ledgerEntries.status, 'pending_approval')
            )
          )
          .returning();

        if (updated.length === 0) {
          throw new LedgerConflictError('Journal entry was modified concurrently.');
        }

        await appendAuditRecordWithExecutor(tx, {
          userId: owner.id,
          trustId: tenantId,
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

  async function reverseLedgerEntryInDb(
    uid: string,
    email: string,
    tenantId: string,
    entryId: number,
    reason: string,
    ipAddress: string
  ) {
    if (!reason || reason.trim().length < 5) {
      throw new LedgerValidationError('Reversal requires a documented reason (>= 5 characters).');
    }
    const owner = await authority.getOrCreateUser(uid, email);

    try {
      return await database.transaction(async tx => {
        const lockKey = `entry:${tenantId}:${entryId}`;
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

        const rows = await tx
          .select()
          .from(ledgerEntries)
          .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
          .limit(1);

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
          .where(and(eq(journalLines.journalId, existing.id), eq(journalLines.tenantId, tenantId)));

        const postedAt = new Date();
        const reversingHash = await sha256Hex(
          `REV|${existing.id}|${uid}|${postedAt.toISOString()}`
        );

        const reversingRows = await tx
          .insert(ledgerEntries)
          .values({
            userId: owner.id,
            tenantId,
            entryNumber: `${existing.entryNumber}-REV`,
            description: `Reversal of ${existing.entryNumber}: ${reason.trim()}`,
            currency: existing.currency,
            status: 'posted',
            actorId: uid,
            approvedBy: uid,
            postedAt,
            idempotencyKey: `rev::${existing.id}`,
            payloadHash: existing.payloadHash,
            entryHash: reversingHash,
          })
          .returning();

        const reversingEntry = reversingRows[0];

        await tx.insert(journalLines).values(
          originalLines.map(l => ({
            journalId: reversingEntry.id,
            userId: owner.id,
            tenantId,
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
          .where(
            and(
              eq(ledgerEntries.id, existing.id),
              eq(ledgerEntries.tenantId, tenantId),
              eq(ledgerEntries.status, 'posted')
            )
          )
          .returning();

        if (markedOriginal.length === 0) {
          throw new LedgerConflictError('Journal entry was already reversed concurrently.');
        }

        await appendAuditRecordWithExecutor(tx, {
          userId: owner.id,
          trustId: tenantId,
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

  return {
    listLedgerAccountsInDb,
    createLedgerAccountInDb,
    listTenantLedgerEntries,
    getLedgerEntryWithLinesInDb,
    submitLedgerEntryInDb,
    approveAndPostLedgerEntryInDb,
    reverseLedgerEntryInDb,
  };
}

const defaultLedgerRepo = createLedgerRepository(db);

export const listLedgerAccountsInDb = defaultLedgerRepo.listLedgerAccountsInDb;
export const createLedgerAccountInDb = defaultLedgerRepo.createLedgerAccountInDb;
export const listTenantLedgerEntries = defaultLedgerRepo.listTenantLedgerEntries;
export const getLedgerEntryWithLinesInDb = defaultLedgerRepo.getLedgerEntryWithLinesInDb;
export const submitLedgerEntryInDb = defaultLedgerRepo.submitLedgerEntryInDb;
export const approveAndPostLedgerEntryInDb = defaultLedgerRepo.approveAndPostLedgerEntryInDb;
export const reverseLedgerEntryInDb = defaultLedgerRepo.reverseLedgerEntryInDb;
