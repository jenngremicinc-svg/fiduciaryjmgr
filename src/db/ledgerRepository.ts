/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Transactional Financial Ledger Repository (FND-02, FND-05, FND-06 / P0-01..P0-05 / P0-A4)
 * Authoritative PostgreSQL persistence pathway:
 * - Explicit tenantId scoping on every read, write, account check, approval, and reversal
 * - Exact BigInt minor-unit fixed-point arithmetic (10^-4 scale) with zero float rounding
 * - Deterministic sorted account row-level locking (SELECT ... FOR UPDATE)
 * - Bounded retry on PostgreSQL 40P01 deadlock / 40001 serialization failure
 * - ISO-4217 currency allowlist & line/account currency compatibility enforcement
 * - Immutable posted entries with DB-enforced reverses_entry_id & reversal idempotency
 * - Durable rejection/failure audit logging committed independently of rolled-back writes
 */

import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import {
  assertSupportedCurrency,
  fromMinorUnits,
  fromMinorUnitsExact,
  journalLines,
  ledgerAccounts,
  ledgerEntries,
  parseAuthoritativeMonetaryInput,
  validateJournalBalanceExact,
} from './schema.ts';
import { createUserRepository } from './users.ts';
import {
  appendAuditRecordWithExecutor,
  createAuditRepository,
} from './auditRepository.ts';
import {
  AuditPersistenceError,
  withTenantContext,
} from './tenantContext.ts';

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

export class SeparationOfDutiesError extends Error {
  public readonly statusCode = 403;
  constructor(message = 'Forbidden: Separation of duties prohibits self-approval.') {
    super(message);
    this.name = 'SeparationOfDutiesError';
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
    debit: string | number;
    credit: string | number;
    currency?: string;
  }>;
}

const VALID_ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
const VALID_ACCOUNT_STATUSES = ['active', 'frozen'] as const;
const MAX_SAFE_JS_MINOR_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { code?: string; cause?: { code?: string } };
  return record.code || record.cause?.code;
}

function isUniqueConstraintError(error: unknown): boolean {
  return getPgErrorCode(error) === '23505';
}

function isRetryablePgConcurrencyError(error: unknown): boolean {
  const code = getPgErrorCode(error);
  return code === '40P01' || code === '40001';
}

async function withSerializableRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (isRetryablePgConcurrencyError(error)) {
        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, 10 * attempt));
          continue;
        }
        throw new LedgerConflictError(
          'Concurrent transaction contention persisted after bounded retries; please retry.'
        );
      }
      throw error;
    }
  }
  throw lastError;
}

function serializeJournalLineForApi(l: typeof journalLines.$inferSelect) {
  const absDebit = l.debitMinor < 0n ? -l.debitMinor : l.debitMinor;
  const absCredit = l.creditMinor < 0n ? -l.creditMinor : l.creditMinor;
  return {
    ...l,
    debitMinor: l.debitMinor.toString(),
    creditMinor: l.creditMinor.toString(),
    debitExact: fromMinorUnitsExact(l.debitMinor),
    creditExact: fromMinorUnitsExact(l.creditMinor),
    debit: absDebit <= MAX_SAFE_JS_MINOR_BIGINT ? fromMinorUnits(l.debitMinor) : null,
    credit: absCredit <= MAX_SAFE_JS_MINOR_BIGINT ? fromMinorUnits(l.creditMinor) : null,
  };
}

function canonicalPayloadForEntry(tenantId: string, input: SubmitLedgerEntryInput): string {
  const entryCurrency = assertSupportedCurrency(input.currency || 'USD');
  return JSON.stringify({
    tenantId,
    entryNumber: input.entryNumber.trim(),
    description: input.description.trim(),
    currency: entryCurrency,
    lines: input.lines.map(l => ({
      accountNumber: l.accountNumber.trim(),
      currency: l.currency ? assertSupportedCurrency(l.currency) : entryCurrency,
      debitMinor: parseAuthoritativeMonetaryInput(l.debit).toString(),
      creditMinor: parseAuthoritativeMonetaryInput(l.credit).toString(),
    })),
  });
}

export function createLedgerRepository(database: LedgerDb = db) {
  const userRepo = createUserRepository(database);
  const auditRepo = createAuditRepository(database);

  async function lockAccountsDeterministically(
    tx: any,
    tenantId: string,
    accountNumbers: string[],
    currency: string
  ) {
    const sorted = [...new Set(accountNumbers)].sort();
    const registered = [];
    for (const acctNum of sorted) {
      const rows = await tx
        .select()
        .from(ledgerAccounts)
        .where(
          and(
            eq(ledgerAccounts.tenantId, tenantId),
            eq(ledgerAccounts.accountNumber, acctNum)
          )
        )
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new LedgerValidationError(`Account "${acctNum}" does not exist in tenant.`);
      }
      const acct = rows[0];
      if (acct.status === 'frozen') {
        throw new LedgerValidationError(
          `Account "${acct.accountNumber}" is frozen and cannot accept postings.`
        );
      }
      if (acct.currency !== currency) {
        throw new LedgerValidationError(
          `Currency mismatch: Account "${acct.accountNumber}" is configured for ${acct.currency}, but entry currency is ${currency}.`
        );
      }
      registered.push(acct);
    }
    return registered;
  }

  /**
   * Persists audit evidence for rejected or failed ledger operations in a standalone
   * tenant-bound transaction and surfaces persistence failures (never silently swallowed).
   */
  async function recordRejectedLedgerAuditSafe(params: {
    userId: number;
    uid: string;
    email: string;
    tenantId: string;
    action: string;
    ipAddress: string;
    metadata: Record<string, unknown>;
  }) {
    try {
      await auditRepo.appendTenantAuditLog({
        userId: params.userId,
        trustId: params.tenantId,
        actorId: params.uid,
        actorName: params.email || params.uid,
        action: params.action,
        ipAddress: params.ipAddress,
        metadata: params.metadata,
      });
    } catch (auditErr) {
      if (auditErr instanceof AuditPersistenceError) {
        throw auditErr;
      }
      throw new AuditPersistenceError('Failed to record rejected ledger audit event.', {
        cause: auditErr,
      });
    }
  }

  async function listLedgerAccountsInDb(tenantId: string) {
    try {
      return await withTenantContext(database, tenantId, { readOnly: true }, async tx =>
        tx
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
          .orderBy(desc(ledgerAccounts.id))
      );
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

    let currency: string;
    try {
      currency = assertSupportedCurrency(input.currency || 'USD');
    } catch (err) {
      throw new LedgerValidationError(
        err instanceof Error ? err.message : `Invalid ISO-4217 currency code: ${String(input.currency)}`
      );
    }

    if (!VALID_ACCOUNT_STATUSES.includes(status)) {
      throw new LedgerValidationError(`Invalid account status: ${String(status)}`);
    }

    const owner = await userRepo.getOrCreateUser(uid, email);

    try {
      return await database.transaction(async tx => {
        await tx.execute(
          sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
        );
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
            currency: account.currency,
            type: account.type,
            status: account.status,
          },
        });

        return account;
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const msg = `Ledger account "${accountNumber}" already exists in tenant "${tenantId}".`;
        await recordRejectedLedgerAuditSafe({
          userId: owner.id,
          uid,
          email,
          tenantId,
          action: 'LEDGER_ACCOUNT_REJECTED',
          ipAddress,
          metadata: { accountNumber, reason: msg },
        });
        throw new LedgerConflictError(msg);
      }
      if (error instanceof LedgerValidationError || error instanceof LedgerConflictError) {
        throw error;
      }
      console.error('Database ledger account creation failed:', error);
      throw new Error('Failed to create ledger account.', { cause: error });
    }
  }

  async function updateLedgerAccountStatusInDb(
    uid: string,
    email: string,
    tenantId: string,
    accountNumber: string,
    status: 'active' | 'frozen',
    reason: string,
    ipAddress: string
  ) {
    const cleanAcct = (accountNumber || '').trim();
    const cleanReason = (reason || '').trim();
    if (!cleanAcct || cleanAcct.length < 2 || cleanAcct.length > 32) {
      throw new LedgerValidationError('Valid accountNumber is required.');
    }
    if (!VALID_ACCOUNT_STATUSES.includes(status)) {
      throw new LedgerValidationError(`Invalid account status: ${String(status)}`);
    }
    if (cleanReason.length < 3) {
      throw new LedgerValidationError('Account status change requires a documented reason (>= 3 characters).');
    }

    const owner = await userRepo.getOrCreateUser(uid, email);

    try {
      return await withSerializableRetry(() =>
        database.transaction(async tx => {
          await tx.execute(
            sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
          );

          const rows = await tx
            .select()
            .from(ledgerAccounts)
            .where(
              and(
                eq(ledgerAccounts.tenantId, tenantId),
                eq(ledgerAccounts.accountNumber, cleanAcct)
              )
            )
            .for('update')
            .limit(1);

          if (rows.length === 0) {
            throw new LedgerNotFoundError(`Account "${cleanAcct}" does not exist in tenant.`);
          }

          const existing = rows[0];
          const updated = await tx
            .update(ledgerAccounts)
            .set({ status })
            .where(
              and(
                eq(ledgerAccounts.id, existing.id),
                eq(ledgerAccounts.tenantId, tenantId)
              )
            )
            .returning();

          await appendAuditRecordWithExecutor(tx, {
            userId: owner.id,
            trustId: tenantId,
            actorId: uid,
            actorName: email || uid,
            action: status === 'frozen' ? 'LEDGER_ACCOUNT_FROZEN' : 'LEDGER_ACCOUNT_ACTIVATED',
            ipAddress,
            metadata: {
              accountId: existing.id,
              accountNumber: existing.accountNumber,
              previousStatus: existing.status,
              newStatus: status,
              reason: cleanReason,
            },
          });

          return updated[0];
        })
      );
    } catch (error) {
      if (
        error instanceof LedgerNotFoundError ||
        error instanceof LedgerValidationError ||
        error instanceof LedgerConflictError
      ) {
        throw error;
      }
      console.error('Database ledger account status update failed:', error);
      throw new Error('Failed to update ledger account status.', { cause: error });
    }
  }

  async function listTenantLedgerEntries(tenantId: string) {
    try {
      return await withTenantContext(database, tenantId, { readOnly: true }, async tx =>
        tx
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
            reversesEntryId: ledgerEntries.reversesEntryId,
            reversalReason: ledgerEntries.reversalReason,
            idempotencyKey: ledgerEntries.idempotencyKey,
            payloadHash: ledgerEntries.payloadHash,
            entryHash: ledgerEntries.entryHash,
            createdAt: ledgerEntries.createdAt,
          })
          .from(ledgerEntries)
          .where(eq(ledgerEntries.tenantId, tenantId))
          .orderBy(desc(ledgerEntries.id))
      );
    } catch (error) {
      console.error('Database ledger entries query failed:', error);
      throw new Error('Failed to load ledger entries.', { cause: error });
    }
  }

  async function getLedgerEntryWithLinesInDb(tenantId: string, entryId: number) {
    return withTenantContext(database, tenantId, { readOnly: true }, async tx => {
      const entries = await tx
        .select()
        .from(ledgerEntries)
        .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
        .limit(1);

      if (entries.length === 0) {
        throw new LedgerNotFoundError('Journal entry not found.');
      }

      const lines = await tx
        .select()
        .from(journalLines)
        .where(and(eq(journalLines.journalId, entryId), eq(journalLines.tenantId, tenantId)));

      return {
        entry: entries[0],
        lines: lines.map(serializeJournalLineForApi),
      };
    });
  }

  async function submitLedgerEntryInDb(
    uid: string,
    email: string,
    tenantId: string,
    input: SubmitLedgerEntryInput,
    ipAddress: string
  ) {
    const owner = await userRepo.getOrCreateUser(uid, email);
    const entryNumber = (input.entryNumber || '').trim();
    const cleanKey = (input.idempotencyKey || '').trim();

    const failValidation = async (reason: string): Promise<never> => {
      await recordRejectedLedgerAuditSafe({
        userId: owner.id,
        uid,
        email,
        tenantId,
        action: 'LEDGER_ENTRY_REJECTED',
        ipAddress,
        metadata: {
          entryNumber: entryNumber || null,
          idempotencyKey: cleanKey || null,
          stage: 'validation',
          reason,
        },
      });
      throw new LedgerValidationError(reason);
    };

    let currency!: string;
    try {
      currency = assertSupportedCurrency(input.currency || 'USD');
    } catch (err) {
      await failValidation(
        err instanceof Error ? err.message : `Invalid ISO-4217 currency code: ${input.currency}`
      );
    }

    if (cleanKey.length < 3 || cleanKey.length > 128) {
      await failValidation('An idempotencyKey (3–128 characters) is required.');
    }
    if (entryNumber.length < 2) {
      await failValidation('An entryNumber is required.');
    }
    if (!Array.isArray(input.lines) || input.lines.length < 2) {
      await failValidation('At least two journal lines are required.');
    }

    for (const line of input.lines) {
      if (!line.accountNumber || line.accountNumber.trim().length < 2) {
        await failValidation('Each journal line must specify a valid accountNumber.');
      }
      if (line.currency !== undefined) {
        let lineCurrency!: string;
        try {
          lineCurrency = assertSupportedCurrency(line.currency);
        } catch (err) {
          await failValidation(
            err instanceof Error ? err.message : `Invalid line currency: ${line.currency}`
          );
        }
        if (lineCurrency !== currency) {
          await failValidation(
            `Currency mismatch: line account "${line.accountNumber.trim()}" currency ${lineCurrency} does not match entry currency ${currency}.`
          );
        }
      }
    }

    let balanceCheck!: ReturnType<typeof validateJournalBalanceExact>;
    let parsedLines!: Array<{
      accountNumber: string;
      currency: string;
      debitMinor: bigint;
      creditMinor: bigint;
    }>;
    let payloadHash!: string;
    try {
      balanceCheck = validateJournalBalanceExact(input.lines);
      if (!balanceCheck.isValid) {
        await failValidation(balanceCheck.error || 'Journal entry is unbalanced.');
      }
      parsedLines = input.lines.map(l => ({
        accountNumber: l.accountNumber.trim(),
        currency,
        debitMinor: parseAuthoritativeMonetaryInput(l.debit),
        creditMinor: parseAuthoritativeMonetaryInput(l.credit),
      }));
      payloadHash = await sha256Hex(canonicalPayloadForEntry(tenantId, input));
    } catch (error) {
      if (error instanceof LedgerValidationError) throw error;
      await failValidation(
        error instanceof Error ? error.message : 'Invalid monetary amount.'
      );
    }

    const uniqueAccountNumbers = Array.from(
      new Set(parsedLines.map(l => l.accountNumber))
    );

    try {
      return await withSerializableRetry(() =>
        database.transaction(async tx => {
          await tx.execute(
            sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
          );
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

          await lockAccountsDeterministically(tx, tenantId, uniqueAccountNumbers, currency);

          const createdAtIso = new Date().toISOString();
          const entryHash = await sha256Hex(
            `${tenantId}|${entryNumber}|${payloadHash}|${createdAtIso}`
          );

          const insertedEntries = await tx
            .insert(ledgerEntries)
            .values({
              userId: owner.id,
              tenantId,
              entryNumber,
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
            parsedLines.map(l => ({
              journalId: entry.id,
              userId: owner.id,
              tenantId,
              accountNumber: l.accountNumber,
              currency: l.currency,
              debitMinor: l.debitMinor,
              creditMinor: l.creditMinor,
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
              totalDebit: balanceCheck.totalDebitExact,
              payloadHash: entry.payloadHash,
            },
          });

          return { entry, idempotentReplay: false };
        })
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await withTenantContext(
          database,
          tenantId,
          { readOnly: true },
          async tx =>
            tx
              .select()
              .from(ledgerEntries)
              .where(
                and(
                  eq(ledgerEntries.tenantId, tenantId),
                  eq(ledgerEntries.idempotencyKey, cleanKey)
                )
              )
              .limit(1)
        );

        if (existing.length > 0) {
          if (existing[0].payloadHash !== payloadHash) {
            const conflictMsg = 'Idempotency conflict: payload differs from original submission.';
            await recordRejectedLedgerAuditSafe({
              userId: owner.id,
              uid,
              email,
              tenantId,
              action: 'LEDGER_ENTRY_REJECTED',
              ipAddress,
              metadata: {
                entryNumber,
                idempotencyKey: cleanKey,
                stage: 'idempotency_conflict',
                reason: conflictMsg,
              },
            });
            throw new LedgerConflictError(conflictMsg);
          }
          return { entry: existing[0], idempotentReplay: true };
        }
      }

      const reason = error instanceof Error ? error.message : 'Failed to submit ledger entry.';
      await recordRejectedLedgerAuditSafe({
        userId: owner.id,
        uid,
        email,
        tenantId,
        action: 'LEDGER_ENTRY_REJECTED',
        ipAddress,
        metadata: {
          entryNumber,
          idempotencyKey: cleanKey,
          stage: 'transaction',
          reason,
        },
      });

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
    const owner = await userRepo.getOrCreateUser(uid, email);

    try {
      return await withSerializableRetry(() =>
        database.transaction(async tx => {
          await tx.execute(
            sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
          );
          const lockKey = `entry:${tenantId}:${entryId}`;
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

          const rows = await tx
            .select()
            .from(ledgerEntries)
            .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
            .for('update')
            .limit(1);

          if (rows.length === 0) {
            throw new LedgerNotFoundError('Journal entry not found.');
          }

          const existing = rows[0];
          if (existing.actorId === uid) {
            throw new SeparationOfDutiesError(
              'Forbidden: Separation of duties prohibits the submitter from approving their own journal entry.'
            );
          }
          if (existing.status !== 'pending_approval') {
            throw new LedgerConflictError(
              `Cannot approve journal entry from state "${existing.status}".`
            );
          }

          const lines = await tx
            .select()
            .from(journalLines)
            .where(and(eq(journalLines.journalId, existing.id), eq(journalLines.tenantId, tenantId)));

          if (lines.length < 2) {
            throw new LedgerValidationError('Journal entry must contain at least two lines.');
          }

          for (const line of lines) {
            if (line.currency !== existing.currency) {
              throw new LedgerValidationError(
                `Currency mismatch: line for account "${line.accountNumber}" uses ${line.currency}, entry requires ${existing.currency}.`
              );
            }
          }

          const accountNumbers = Array.from(new Set(lines.map(l => l.accountNumber)));
          await lockAccountsDeterministically(tx, tenantId, accountNumbers, existing.currency);

          let totalDebitMinor = 0n;
          let totalCreditMinor = 0n;
          for (const l of lines) {
            if (l.debitMinor < 0n || l.creditMinor < 0n || (l.debitMinor > 0n && l.creditMinor > 0n)) {
              throw new LedgerValidationError('Invalid journal line debit/credit invariant.');
            }
            totalDebitMinor += l.debitMinor;
            totalCreditMinor += l.creditMinor;
          }

          if (totalDebitMinor !== totalCreditMinor || totalDebitMinor <= 0n) {
            throw new LedgerValidationError(
              `Unbalanced journal: Total Debits ($${fromMinorUnitsExact(totalDebitMinor)}) must equal Total Credits ($${fromMinorUnitsExact(totalCreditMinor)}).`
            );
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
              currency: existing.currency,
              totalDebit: fromMinorUnitsExact(totalDebitMinor),
              postedHash,
            },
          });

          return updated[0];
        })
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to approve ledger entry.';
      await recordRejectedLedgerAuditSafe({
        userId: owner.id,
        uid,
        email,
        tenantId,
        action:
          error instanceof SeparationOfDutiesError
            ? 'SEPARATION_OF_DUTIES_VIOLATION'
            : 'LEDGER_APPROVAL_REJECTED',
        ipAddress,
        metadata: { journalId: entryId, reason },
      });

      if (
        error instanceof SeparationOfDutiesError ||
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
    ipAddress: string,
    idempotencyKey?: string
  ) {
    const owner = await userRepo.getOrCreateUser(uid, email);
    const cleanReason = (reason || '').trim();

    if (cleanReason.length < 5) {
      const msg = 'Reversal requires a documented reason (>= 5 characters).';
      await recordRejectedLedgerAuditSafe({
        userId: owner.id,
        uid,
        email,
        tenantId,
        action: 'LEDGER_REVERSAL_REJECTED',
        ipAddress,
        metadata: { journalId: entryId, reason: msg },
      });
      throw new LedgerValidationError(msg);
    }

    let cleanRevKey: string | undefined;
    if (idempotencyKey !== undefined) {
      cleanRevKey = idempotencyKey.trim();
      if (cleanRevKey.length < 3 || cleanRevKey.length > 128) {
        const msg = 'Reversal idempotencyKey must be 3–128 characters.';
        await recordRejectedLedgerAuditSafe({
          userId: owner.id,
          uid,
          email,
          tenantId,
          action: 'LEDGER_REVERSAL_REJECTED',
          ipAddress,
          metadata: { journalId: entryId, reason: msg },
        });
        throw new LedgerValidationError(msg);
      }
    }

    const reversalPayloadHash = await sha256Hex(
      JSON.stringify({ tenantId, entryId, reason: cleanReason })
    );

    try {
      return await withSerializableRetry(() =>
        database.transaction(async tx => {
          await tx.execute(
            sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
          );
          const lockKey = `entry:${tenantId}:${entryId}`;
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

          const rows = await tx
            .select()
            .from(ledgerEntries)
            .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
            .for('update')
            .limit(1);

          if (rows.length === 0) {
            throw new LedgerNotFoundError('Journal entry not found.');
          }

          const existing = rows[0];
          if (existing.status === 'reversed') {
            if (cleanRevKey && existing.reversedByEntryId) {
              const revRows = await tx
                .select()
                .from(ledgerEntries)
                .where(
                  and(
                    eq(ledgerEntries.id, existing.reversedByEntryId),
                    eq(ledgerEntries.tenantId, tenantId)
                  )
                )
                .limit(1);

              const expectedRevIdemKey = `rev::${existing.id}::${cleanRevKey}`;
              if (revRows.length > 0 && revRows[0].idempotencyKey === expectedRevIdemKey) {
                if (revRows[0].payloadHash === reversalPayloadHash) {
                  return {
                    originalEntry: existing,
                    reversingEntry: revRows[0],
                    idempotentReplay: true,
                  };
                }
                throw new LedgerConflictError(
                  'Reversal idempotency conflict: payload differs from original reversal.'
                );
              }
            }

            throw new LedgerConflictError(
              `Only posted entries can be reversed (current state: ${existing.status}).`
            );
          }

          if (existing.status !== 'posted') {
            throw new LedgerConflictError(
              `Only posted entries can be reversed (current state: ${existing.status}).`
            );
          }

          const originalLines = await tx
            .select()
            .from(journalLines)
            .where(and(eq(journalLines.journalId, existing.id), eq(journalLines.tenantId, tenantId)));

          const accountNumbers = Array.from(new Set(originalLines.map(l => l.accountNumber)));
          if (accountNumbers.length > 0) {
            await lockAccountsDeterministically(tx, tenantId, accountNumbers, existing.currency);
          }

          const postedAt = new Date();
          const reversingHash = await sha256Hex(
            `REV|${existing.id}|${uid}|${reversalPayloadHash}|${postedAt.toISOString()}`
          );
          const storedIdempotencyKey = cleanRevKey
            ? `rev::${existing.id}::${cleanRevKey}`
            : `rev::${existing.id}`;

          const reversingRows = await tx
            .insert(ledgerEntries)
            .values({
              userId: owner.id,
              tenantId,
              entryNumber: `${existing.entryNumber}-REV`,
              description: `Reversal of ${existing.entryNumber}: ${cleanReason}`,
              currency: existing.currency,
              status: 'pending_approval',
              actorId: uid,
              approvedBy: uid,
              postedAt,
              reversesEntryId: existing.id,
              idempotencyKey: storedIdempotencyKey,
              payloadHash: reversalPayloadHash,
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
              currency: l.currency,
              debitMinor: l.creditMinor,
              creditMinor: l.debitMinor,
            }))
          );

          const updatedReversingRows = await tx
            .update(ledgerEntries)
            .set({ status: 'posted' })
            .where(eq(ledgerEntries.id, reversingEntry.id))
            .returning();

          const finalReversingEntry = updatedReversingRows[0];

          const markedOriginal = await tx
            .update(ledgerEntries)
            .set({
              status: 'reversed',
              reversedByEntryId: finalReversingEntry.id,
              reversalReason: cleanReason,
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
              reversingJournalId: finalReversingEntry.id,
              reversesEntryId: existing.id,
              idempotencyKey: cleanRevKey ?? null,
              reason: cleanReason,
            },
          });

          return {
            originalEntry: markedOriginal[0],
            reversingEntry: finalReversingEntry,
            idempotentReplay: false,
          };
        })
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        if (cleanRevKey) {
          const replayMatch = await withTenantContext(
            database,
            tenantId,
            { readOnly: true },
            async tx => {
              const existingRev = await tx
                .select()
                .from(ledgerEntries)
                .where(
                  and(
                    eq(ledgerEntries.tenantId, tenantId),
                    eq(ledgerEntries.reversesEntryId, entryId)
                  )
                )
                .limit(1);

              if (
                existingRev.length > 0 &&
                existingRev[0].idempotencyKey === `rev::${entryId}::${cleanRevKey}` &&
                existingRev[0].payloadHash === reversalPayloadHash
              ) {
                const origRows = await tx
                  .select()
                  .from(ledgerEntries)
                  .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.tenantId, tenantId)))
                  .limit(1);
                if (origRows.length > 0) {
                  return {
                    originalEntry: origRows[0],
                    reversingEntry: existingRev[0],
                    idempotentReplay: true,
                  };
                }
              }
              return null;
            }
          );

          if (replayMatch) {
            return replayMatch;
          }
        }
        throw new LedgerConflictError('Journal entry has already been reversed.');
      }

      const errReason = error instanceof Error ? error.message : 'Failed to reverse ledger entry.';
      await recordRejectedLedgerAuditSafe({
        userId: owner.id,
        uid,
        email,
        tenantId,
        action: 'LEDGER_REVERSAL_REJECTED',
        ipAddress,
        metadata: { journalId: entryId, reason: errReason },
      });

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

  async function exportTenantLedger(tenantId: string) {
    try {
      return await withTenantContext(database, tenantId, { readOnly: true }, async tx => {
        const entries = await tx
          .select()
          .from(ledgerEntries)
          .where(eq(ledgerEntries.tenantId, tenantId))
          .orderBy(desc(ledgerEntries.id));

        const lines = await tx
          .select()
          .from(journalLines)
          .where(eq(journalLines.tenantId, tenantId))
          .orderBy(journalLines.id);

        return {
          tenantId,
          exportedAt: new Date().toISOString(),
          entryCount: entries.length,
          lineCount: lines.length,
          entries: entries.map(e => ({
            ...e,
            lines: lines
              .filter(l => l.journalId === e.id)
              .map(serializeJournalLineForApi),
          })),
        };
      });
    } catch (error) {
      console.error('Failed to export tenant ledger:', error);
      throw new Error('Failed to export tenant ledger data.', { cause: error });
    }
  }

  return {
    listLedgerAccountsInDb,
    createLedgerAccountInDb,
    updateLedgerAccountStatusInDb,
    listTenantLedgerEntries,
    getLedgerEntryWithLinesInDb,
    submitLedgerEntryInDb,
    approveAndPostLedgerEntryInDb,
    reverseLedgerEntryInDb,
    exportTenantLedger,
  };
}

const defaultLedgerRepo = createLedgerRepository(db);

export const listLedgerAccountsInDb = defaultLedgerRepo.listLedgerAccountsInDb;
export const createLedgerAccountInDb = defaultLedgerRepo.createLedgerAccountInDb;
export const updateLedgerAccountStatusInDb = defaultLedgerRepo.updateLedgerAccountStatusInDb;
export const listTenantLedgerEntries = defaultLedgerRepo.listTenantLedgerEntries;
export const getLedgerEntryWithLinesInDb = defaultLedgerRepo.getLedgerEntryWithLinesInDb;
export const submitLedgerEntryInDb = defaultLedgerRepo.submitLedgerEntryInDb;
export const approveAndPostLedgerEntryInDb = defaultLedgerRepo.approveAndPostLedgerEntryInDb;
export const reverseLedgerEntryInDb = defaultLedgerRepo.reverseLedgerEntryInDb;
export const exportTenantLedger = defaultLedgerRepo.exportTenantLedger;
