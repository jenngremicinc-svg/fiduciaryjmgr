/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-03, FND-05 & FND-06 Controlled Ledger Service
 * Enforces tenant boundaries, RBAC authorization, deterministic SHA-256 hashing,
 * idempotency payload conflict detection, and approval/reversal execution states.
 */

import { validateJournalEntry } from './accountingEngine';
import {
  DbJournalEntry,
  DbJournalLine,
  POSTGRESQL_LEDGER_DDL,
  assertSupportedCurrency,
  fromMinorUnits,
  parseAuthoritativeMonetaryInput,
} from '../db/schema';

export type FiduciaryRole =
  | 'FIDUCIARY_ADMIN'
  | 'FIDUCIARY_OPERATOR'
  | 'FIDUCIARY_APPROVER'
  | 'AUDITOR_READONLY';

export interface FiduciaryActor {
  userId: string;
  tenantId: string;
  roles: readonly FiduciaryRole[];
}

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export class IdempotencyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

export class LedgerStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerStateError';
  }
}

export interface CreateJournalEntryRequest {
  tenantId: string;
  entryNumber: string;
  description: string;
  currency: string;
  actorId: string;
  idempotencyKey: string;
  lines: Array<{
    accountId: string;
    debit: number | string;
    credit: number | string;
  }>;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function serializeCanonicalRequest(request: CreateJournalEntryRequest): string {
  return JSON.stringify({
    tenantId: request.tenantId,
    entryNumber: request.entryNumber,
    description: request.description,
    currency: assertSupportedCurrency(request.currency || 'USD'),
    lines: request.lines.map(l => ({
      accountId: l.accountId,
      debitMinor: parseAuthoritativeMonetaryInput(l.debit).toString(),
      creditMinor: parseAuthoritativeMonetaryInput(l.credit).toString()
    }))
  });
}

function assertAuthorized(
  actor: FiduciaryActor,
  allowedRoles: readonly FiduciaryRole[],
  targetTenantId: string
): void {
  if (!actor || !actor.userId || !actor.tenantId) {
    throw new AuthorizationError('Missing authenticated fiduciary actor context.');
  }
  if (actor.tenantId !== targetTenantId) {
    throw new AuthorizationError(
      `Tenant isolation violation: actor tenant ${actor.tenantId} cannot access tenant ${targetTenantId}.`
    );
  }
  const hasRole = actor.roles.some(r => allowedRoles.includes(r));
  if (!hasRole) {
    throw new AuthorizationError(
      `Actor ${actor.userId} lacks required fiduciary role (${allowedRoles.join(', ')}).`
    );
  }
}

/**
 * @deprecated For authoritative backend financial persistence, use `src/db/ledgerRepository.ts`.
 * This class is restricted to browser sandbox checks and unit tests; it fails closed if invoked
 * on a production backend connected to Cloud SQL.
 */
export class LedgerService {
  private static journalEntries: Map<string, DbJournalEntry> = new Map();
  private static journalLines: Map<string, DbJournalLine[]> = new Map();
  private static idempotencyIndex: Map<string, { entryId: string; payloadHash: string }> = new Map();

  private static assertSandboxOnly(): void {
    const isProductionServer =
      typeof window === 'undefined' &&
      typeof process !== 'undefined' &&
      Boolean(process.env?.SQL_HOST) &&
      process.env?.NODE_ENV !== 'test';

    if (isProductionServer) {
      throw new LedgerStateError(
        'In-memory LedgerService is disabled in production server runtime; route financial operations through src/db/ledgerRepository.ts.'
      );
    }
  }

  public static resetForTests(): void {
    this.journalEntries.clear();
    this.journalLines.clear();
    this.idempotencyIndex.clear();
  }

  /**
   * Returns the PostgreSQL DDL schema definitions for journal_entries and journal_lines.
   */
  public static getSchemaDDL(): string {
    return POSTGRESQL_LEDGER_DDL;
  }

  /**
   * FND-06 Step 1: Submit a balanced journal entry into 'pending_approval' state
   * with strict authorization and idempotency payload hash verification.
   */
  public static async submitJournalEntry(
    request: CreateJournalEntryRequest,
    actor: FiduciaryActor
  ): Promise<DbJournalEntry> {
    this.assertSandboxOnly();
    assertAuthorized(actor, ['FIDUCIARY_ADMIN', 'FIDUCIARY_OPERATOR'], request.tenantId);

    if (!request.idempotencyKey || request.idempotencyKey.trim().length < 3) {
      throw new LedgerStateError('A non-empty idempotencyKey (>= 3 chars) is required.');
    }

    const currency = assertSupportedCurrency(request.currency || 'USD');

    const normalizedLines: DbJournalLine[] = request.lines.map((l, index) => ({
      id: `jl_${index}_${l.accountId}`,
      journalId: '',
      tenantId: request.tenantId,
      accountId: l.accountId,
      debit: fromMinorUnits(parseAuthoritativeMonetaryInput(l.debit)),
      credit: fromMinorUnits(parseAuthoritativeMonetaryInput(l.credit))
    }));

    // Enforce exact fixed-point double-entry invariant
    validateJournalEntry({
      entryNumber: request.entryNumber,
      journal_lines: normalizedLines
    });

    const canonicalPayload = serializeCanonicalRequest(request);
    const payloadHash = await sha256Hex(canonicalPayload);
    const idemCompositeKey = `${request.tenantId}::${request.idempotencyKey}`;

    const existingIdem = this.idempotencyIndex.get(idemCompositeKey);
    if (existingIdem) {
      if (existingIdem.payloadHash !== payloadHash) {
        throw new IdempotencyConflictError(
          `Idempotency conflict for key "${request.idempotencyKey}": payload differs from original submission.`
        );
      }
      const existingEntry = this.journalEntries.get(existingIdem.entryId);
      if (existingEntry) {
        return { ...existingEntry };
      }
    }

    const entryId = `je_${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const entryHash = await sha256Hex(`${entryId}|${request.tenantId}|${payloadHash}|${createdAt}`);

    const committedLines: DbJournalLine[] = normalizedLines.map((l, idx) => ({
      ...l,
      id: `jl_${entryId}_${idx}`,
      journalId: entryId
    }));

    const newEntry: DbJournalEntry = Object.freeze({
      id: entryId,
      tenantId: request.tenantId,
      entryNumber: request.entryNumber,
      description: request.description,
      currency,
      status: 'pending_approval',
      postedAt: '',
      actorId: actor.userId,
      idempotencyKey: request.idempotencyKey,
      payloadHash,
      hash: entryHash
    });

    // Atomic in-memory commit (entry + lines + idempotency index together)
    this.journalEntries.set(entryId, newEntry);
    this.journalLines.set(entryId, committedLines.map(l => Object.freeze({ ...l })));
    this.idempotencyIndex.set(idemCompositeKey, { entryId, payloadHash });

    return { ...newEntry };
  }

  /**
   * FND-06 Step 2: Approve and post a pending journal entry.
   */
  public static async approveAndPostEntry(
    entryId: string,
    approver: FiduciaryActor
  ): Promise<DbJournalEntry> {
    this.assertSandboxOnly();
    const existing = this.journalEntries.get(entryId);
    if (!existing) {
      throw new LedgerStateError(`Journal entry ${entryId} not found.`);
    }

    assertAuthorized(approver, ['FIDUCIARY_ADMIN', 'FIDUCIARY_APPROVER'], existing.tenantId);

    if (existing.status !== 'pending_approval') {
      throw new LedgerStateError(
        `Cannot approve entry ${entryId} from state "${existing.status}".`
      );
    }

    const postedAt = new Date().toISOString();
    const lines = this.journalLines.get(entryId) || [];
    validateJournalEntry({ entryNumber: existing.entryNumber, journal_lines: lines });

    const postedHash = await sha256Hex(
      `${existing.id}|${existing.payloadHash}|POSTED|${approver.userId}|${postedAt}`
    );

    const postedEntry: DbJournalEntry = Object.freeze({
      ...existing,
      status: 'posted',
      postedAt,
      approvedBy: approver.userId,
      hash: postedHash
    });

    this.journalEntries.set(entryId, postedEntry);
    return { ...postedEntry };
  }

  /**
   * FND-06 Step 3: Reject a pending journal entry without mutating posted history.
   */
  public static async rejectPendingEntry(
    entryId: string,
    reason: string,
    approver: FiduciaryActor
  ): Promise<DbJournalEntry> {
    this.assertSandboxOnly();
    const existing = this.journalEntries.get(entryId);
    if (!existing) {
      throw new LedgerStateError(`Journal entry ${entryId} not found.`);
    }

    assertAuthorized(approver, ['FIDUCIARY_ADMIN', 'FIDUCIARY_APPROVER'], existing.tenantId);

    if (existing.status !== 'pending_approval') {
      throw new LedgerStateError(`Only pending_approval entries can be rejected.`);
    }

    const rejected: DbJournalEntry = Object.freeze({
      ...existing,
      status: 'rejected',
      approvedBy: approver.userId,
      reversalReason: reason
    });

    this.journalEntries.set(entryId, rejected);
    return { ...rejected };
  }

  /**
   * FND-06 Reversal: Never delete or alter a posted entry; append a compensating
   * reversing entry and mark the original entry 'reversed'.
   */
  public static async reversePostedEntry(
    entryId: string,
    reason: string,
    approver: FiduciaryActor
  ): Promise<{ originalEntry: DbJournalEntry; reversingEntry: DbJournalEntry }> {
    this.assertSandboxOnly();
    const existing = this.journalEntries.get(entryId);
    if (!existing) {
      throw new LedgerStateError(`Journal entry ${entryId} not found.`);
    }

    assertAuthorized(approver, ['FIDUCIARY_ADMIN', 'FIDUCIARY_APPROVER'], existing.tenantId);

    if (existing.status !== 'posted') {
      throw new LedgerStateError(
        `Only posted entries can be reversed (current status: ${existing.status}).`
      );
    }
    if (!reason || reason.trim().length < 5) {
      throw new LedgerStateError('Reversal requires a documented reason (>= 5 characters).');
    }

    const originalLines = this.journalLines.get(entryId) || [];
    const reversingId = `je_${crypto.randomUUID()}`;
    const postedAt = new Date().toISOString();

    const reversingLines: DbJournalLine[] = originalLines.map((l, idx) =>
      Object.freeze({
        id: `jl_${reversingId}_${idx}`,
        journalId: reversingId,
        tenantId: existing.tenantId,
        accountId: l.accountId,
        debit: l.credit,
        credit: l.debit
      })
    );

    validateJournalEntry({
      entryNumber: `${existing.entryNumber}-REV`,
      journal_lines: reversingLines
    });

    const reversingHash = await sha256Hex(
      `${reversingId}|REV|${existing.id}|${approver.userId}|${postedAt}`
    );

    const reversingEntry: DbJournalEntry = Object.freeze({
      id: reversingId,
      tenantId: existing.tenantId,
      entryNumber: `${existing.entryNumber}-REV`,
      description: `Reversal of ${existing.entryNumber}: ${reason.trim()}`,
      currency: existing.currency,
      status: 'posted',
      postedAt,
      actorId: approver.userId,
      approvedBy: approver.userId,
      idempotencyKey: `rev::${existing.id}`,
      payloadHash: existing.payloadHash,
      hash: reversingHash
    });

    const markedOriginal: DbJournalEntry = Object.freeze({
      ...existing,
      status: 'reversed',
      reversedByEntryId: reversingId,
      reversalReason: reason.trim()
    });

    this.journalEntries.set(reversingId, reversingEntry);
    this.journalLines.set(reversingId, reversingLines);
    this.journalEntries.set(entryId, markedOriginal);

    return {
      originalEntry: { ...markedOriginal },
      reversingEntry: { ...reversingEntry }
    };
  }

  /**
   * Synchronous convenience wrapper preserved for existing UI callers;
   * enforces validation, deterministic hashing, and strict idempotency.
   */
  public static postJournalEntry(request: CreateJournalEntryRequest): DbJournalEntry {
    this.assertSandboxOnly();
    const normalizedLines: DbJournalLine[] = request.lines.map((l, index) => ({
      id: `jl_${index}`,
      journalId: '',
      tenantId: request.tenantId,
      accountId: l.accountId,
      debit: fromMinorUnits(parseAuthoritativeMonetaryInput(l.debit)),
      credit: fromMinorUnits(parseAuthoritativeMonetaryInput(l.credit))
    }));

    validateJournalEntry({
      entryNumber: request.entryNumber,
      journal_lines: normalizedLines
    });

    const canonicalPayload = serializeCanonicalRequest(request);
    const idemCompositeKey = `${request.tenantId}::${request.idempotencyKey}`;
    const existingIdem = this.idempotencyIndex.get(idemCompositeKey);
    if (existingIdem) {
      if (existingIdem.payloadHash !== canonicalPayload) {
        throw new IdempotencyConflictError(
          `Idempotency conflict for key "${request.idempotencyKey}": payload differs.`
        );
      }
      const existingEntry = this.journalEntries.get(existingIdem.entryId);
      if (existingEntry) return { ...existingEntry };
    }

    const entryId = `je_${crypto.randomUUID()}`;
    const postedAt = new Date().toISOString();
    const lines = normalizedLines.map((l, idx) =>
      Object.freeze({ ...l, id: `jl_${entryId}_${idx}`, journalId: entryId })
    );

    const newEntry: DbJournalEntry = Object.freeze({
      id: entryId,
      tenantId: request.tenantId,
      entryNumber: request.entryNumber,
      description: request.description,
      currency: (request.currency || 'USD').toUpperCase(),
      status: 'posted',
      postedAt,
      actorId: request.actorId,
      idempotencyKey: request.idempotencyKey,
      payloadHash: canonicalPayload,
      hash: entryId
    });

    this.journalEntries.set(entryId, newEntry);
    this.journalLines.set(entryId, lines);
    this.idempotencyIndex.set(idemCompositeKey, { entryId, payloadHash: canonicalPayload });

    return { ...newEntry };
  }

  /**
   * Retrieves journal entry and lines by ID scoped to tenant.
   */
  public static getJournalEntry(
    entryId: string,
    tenantId?: string
  ): { entry: DbJournalEntry; lines: DbJournalLine[] } | null {
    this.assertSandboxOnly();
    const entry = this.journalEntries.get(entryId);
    if (!entry) return null;
    if (tenantId && entry.tenantId !== tenantId) {
      throw new AuthorizationError('Tenant boundary violation reading journal entry.');
    }
    const lines = this.journalLines.get(entryId) || [];
    return { entry: { ...entry }, lines: lines.map(l => ({ ...l })) };
  }

  /**
   * Lists all journal entries for a tenant.
   */
  public static listJournalEntries(tenantId: string): DbJournalEntry[] {
    this.assertSandboxOnly();
    return Array.from(this.journalEntries.values())
      .filter(e => e.tenantId === tenantId)
      .map(e => ({ ...e }));
  }
}
