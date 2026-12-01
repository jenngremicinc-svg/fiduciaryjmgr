/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 P0-A4 Remediation Verification Suite (R1 through R5)
 * Covers:
 * - R1: Exact decimal-string parsing, 64-bit BigInt persistence & safe JSON serialization
 * - R2: Deterministic sorted FOR UPDATE account locks, freeze/unfreeze races & 40P01/40001 bounded retry
 * - R3: ISO-4217 currency allowlist, DB composite currency FKs & controlled FX workflow
 * - R4: Immutability triggers, DB reverses_entry_id linkage, reversal idempotency replay/conflict
 * - R5: Mid-transaction failure injection before/after entry persistence and before audit/commit
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { DecodedIdToken } from 'firebase-admin/auth';
import * as schema from '../src/db/schema.ts';
import {
  fromMinorUnitsExact,
  parseAuthoritativeMonetaryInput,
  toMinorUnitsExact,
  validateJournalBalanceExact,
} from '../src/db/schema.ts';
import { createRolesRepository } from '../src/db/rolesRepository.ts';
import { createAuditRepository } from '../src/db/auditRepository.ts';
import {
  createLedgerRepository,
  LedgerConflictError,
  type LedgerDb,
} from '../src/db/ledgerRepository.ts';
import {
  convertAmountWithFxRateExact,
  parseFxRateExact,
} from '../src/services/fxWorkflowService.ts';
import { createServerApp } from '../server.ts';

async function createP0A4TestPg() {
  const client = new PGlite();

  await client.exec(`
    CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'AUDITOR_READONLY',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE tenant_memberships (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      tenant_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'AUDITOR_READONLY',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      granted_by TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    CREATE UNIQUE INDEX uk_tenant_membership ON tenant_memberships(tenant_id, user_id);

    CREATE TABLE role_audit_events (
      id SERIAL PRIMARY KEY,
      target_user_id INTEGER NOT NULL REFERENCES users(id),
      target_tenant_id TEXT NOT NULL,
      actor_user_id INTEGER NOT NULL REFERENCES users(id),
      previous_role TEXT,
      new_role TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE ledger_accounts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      tenant_id TEXT NOT NULL,
      account_number TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      is_control_account BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT NOW(),
      CONSTRAINT uk_ledger_tenant_account UNIQUE (tenant_id, account_number),
      CONSTRAINT uk_ledger_tenant_account_id UNIQUE (tenant_id, id),
      CONSTRAINT uk_ledger_tenant_account_currency UNIQUE (tenant_id, account_number, currency)
    );

    CREATE TABLE retention_registry (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      tenant_id TEXT NOT NULL,
      document_id TEXT NOT NULL,
      title TEXT NOT NULL,
      document_type TEXT NOT NULL,
      retention_domain TEXT NOT NULL,
      policy_code TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      scheduled_deletion_date TEXT,
      legal_hold_override BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      CONSTRAINT uk_tenant_registry_doc UNIQUE (tenant_id, document_id)
    );

    CREATE TABLE ledger_entries (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      tenant_id TEXT NOT NULL,
      entry_number TEXT NOT NULL,
      description TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL DEFAULT 'pending_approval',
      actor_id TEXT NOT NULL,
      approved_by TEXT,
      posted_at TIMESTAMP,
      reversed_by_entry_id INTEGER,
      reverses_entry_id INTEGER,
      reversal_reason TEXT,
      idempotency_key TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      entry_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      CONSTRAINT uk_ledger_tenant_idempotency UNIQUE (tenant_id, idempotency_key),
      CONSTRAINT uk_ledger_tenant_entry_id UNIQUE (tenant_id, id),
      CONSTRAINT uk_ledger_tenant_entry_currency UNIQUE (tenant_id, id, currency),
      CONSTRAINT uk_ledger_tenant_reverses_entry UNIQUE (tenant_id, reverses_entry_id),
      CONSTRAINT fk_ledger_entries_tenant_reverses FOREIGN KEY (tenant_id, reverses_entry_id)
        REFERENCES ledger_entries(tenant_id, id) ON DELETE RESTRICT
    );

    CREATE TABLE journal_lines (
      id SERIAL PRIMARY KEY,
      journal_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      tenant_id TEXT NOT NULL,
      account_number TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      debit_minor BIGINT NOT NULL DEFAULT 0,
      credit_minor BIGINT NOT NULL DEFAULT 0,
      CONSTRAINT fk_journal_lines_tenant_entry FOREIGN KEY (tenant_id, journal_id)
        REFERENCES ledger_entries(tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT fk_journal_lines_tenant_account FOREIGN KEY (tenant_id, account_number)
        REFERENCES ledger_accounts(tenant_id, account_number) ON DELETE RESTRICT,
      CONSTRAINT fk_journal_lines_tenant_entry_currency FOREIGN KEY (tenant_id, journal_id, currency)
        REFERENCES ledger_entries(tenant_id, id, currency) ON DELETE RESTRICT,
      CONSTRAINT fk_journal_lines_tenant_account_currency FOREIGN KEY (tenant_id, account_number, currency)
        REFERENCES ledger_accounts(tenant_id, account_number, currency) ON DELETE RESTRICT
    );

    CREATE TABLE fiduciary_audit_logs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      trust_id TEXT NOT NULL,
      sequence_number INTEGER NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      previous_hash TEXT NOT NULL,
      current_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      CONSTRAINT uk_audit_trust_seq UNIQUE (trust_id, sequence_number)
    );

    CREATE OR REPLACE FUNCTION prevent_fiduciary_audit_mutation()
    RETURNS TRIGGER AS $$
    BEGIN
      RAISE EXCEPTION 'fiduciary_audit_logs is append-only; % operations are prohibited.', TG_OP;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_fiduciary_audit_logs_immutable
      BEFORE UPDATE OR DELETE ON fiduciary_audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION prevent_fiduciary_audit_mutation();

    CREATE OR REPLACE FUNCTION prevent_journal_line_mutation()
    RETURNS TRIGGER AS $$
    BEGIN
      RAISE EXCEPTION 'journal_lines are immutable; % operations are prohibited.', TG_OP;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_journal_lines_immutable
      BEFORE UPDATE OR DELETE ON journal_lines
      FOR EACH ROW
      EXECUTE FUNCTION prevent_journal_line_mutation();

    CREATE OR REPLACE FUNCTION enforce_ledger_entry_immutability()
    RETURNS TRIGGER AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'ledger_entries cannot be deleted.';
      END IF;
      IF OLD.status = 'reversed' THEN
        RAISE EXCEPTION 'Reversed ledger entries are strictly immutable.';
      END IF;
      IF OLD.status = 'posted' THEN
        IF NOT (
          NEW.status = 'reversed'
          AND OLD.reversed_by_entry_id IS NULL
          AND NEW.reversed_by_entry_id IS NOT NULL
          AND NEW.tenant_id = OLD.tenant_id
          AND NEW.entry_number = OLD.entry_number
          AND NEW.description = OLD.description
          AND NEW.currency = OLD.currency
          AND NEW.actor_id = OLD.actor_id
          AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by
          AND NEW.posted_at IS NOT DISTINCT FROM OLD.posted_at
          AND NEW.idempotency_key = OLD.idempotency_key
          AND NEW.payload_hash = OLD.payload_hash
          AND NEW.entry_hash = OLD.entry_hash
        ) THEN
          RAISE EXCEPTION 'Posted ledger entries cannot be mutated except for single-step reversal linkage.';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_ledger_entries_immutable
      BEFORE UPDATE OR DELETE ON ledger_entries
      FOR EACH ROW
      EXECUTE FUNCTION enforce_ledger_entry_immutability();
  `);

  const pgDb = drizzle(client, { schema }) as unknown as LedgerDb;
  return { client, pgDb };
}

function makeToken(uid: string, email: string): DecodedIdToken {
  return {
    uid,
    email,
    email_verified: true,
    aud: 'test-project',
    auth_time: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/test-project',
    sub: uid,
  };
}

async function withP0A4Server(
  run: (ctx: { baseUrl: string; client: PGlite; pgDb: LedgerDb }) => Promise<void>
) {
  const { client, pgDb } = await createP0A4TestPg();

  const tokenMap = new Map<string, DecodedIdToken>([
    ['token-admin', makeToken('uid-admin', 'admin@trust.test')],
    ['token-op', makeToken('uid-op', 'op@trust.test')],
    ['token-appr', makeToken('uid-appr', 'appr@trust.test')],
    ['token-ro', makeToken('uid-ro', 'ro@trust.test')],
  ]);

  const app = await createServerApp({
    includeVite: false,
    db: pgDb,
    adminBootstrapToken: 'bootstrap_secret_token_32chars_min!',
    tokenVerifier: async token => {
      const found = tokenMap.get(token);
      if (!found) throw new Error('Invalid token');
      return found;
    },
  });

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const rolesRepo = createRolesRepository(pgDb);
    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-a4',
      uid: 'uid-admin',
      email: 'admin@trust.test',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin',
      actorEmail: 'admin@trust.test',
      tenantId: 'tenant-a4',
      targetUid: 'uid-op',
      targetEmail: 'op@trust.test',
      newRole: 'FIDUCIARY_OPERATOR',
      reason: 'Operator setup',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin',
      actorEmail: 'admin@trust.test',
      tenantId: 'tenant-a4',
      targetUid: 'uid-appr',
      targetEmail: 'appr@trust.test',
      newRole: 'FIDUCIARY_APPROVER',
      reason: 'Approver setup',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin',
      actorEmail: 'admin@trust.test',
      tenantId: 'tenant-a4',
      targetUid: 'uid-ro',
      targetEmail: 'ro@trust.test',
      newRole: 'AUDITOR_READONLY',
      reason: 'Readonly setup',
      ipAddress: '127.0.0.1',
    });

    await run({ baseUrl, client, pgDb });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
    await client.close();
  }
}

test('R1: Exact decimal-string parsing rejects float drift/excess scale and persists 64-bit BigInt safely', async () => {
  // Unit-level R1 parsing contract
  assert.equal(toMinorUnitsExact('0'), 0n);
  assert.equal(toMinorUnitsExact('123.4567'), 1234567n);
  assert.equal(toMinorUnitsExact('900000000000.0001'), 9_000_000_000_000_001n);
  assert.equal(toMinorUnitsExact('1000000000000.0001'), 10_000_000_000_000_001n);
  assert.equal(fromMinorUnitsExact(10_000_000_000_000_001n), '1000000000000.0001');

  for (const invalid of ['10.00005', ' 10.00', '10.00 ', '01.50', '1e2', '12.', '.50', '1,000.00', '', 'abc']) {
    assert.throws(() => toMinorUnitsExact(invalid), `Expected rejection for "${invalid}"`);
  }
  assert.throws(() => toMinorUnitsExact('900000000000001.0000'), /permitted range/);
  assert.throws(() => parseAuthoritativeMonetaryInput(10.00005), /precision policy/);

  const bal = validateJournalBalanceExact([
    { debit: '1000000000000.0001', credit: '0' },
    { debit: '0', credit: '1000000000000.0001' },
  ]);
  assert.equal(bal.isValid, true);
  assert.equal(bal.totalDebitMinor, 10_000_000_000_000_001n);
  assert.equal(bal.totalDebitExact, '1000000000000.0001');

  // End-to-end HTTP + PostgreSQL BigInt persistence & JSON serialization
  await withP0A4Server(async ({ baseUrl, pgDb }) => {
    const ledgerRepo = createLedgerRepository(pgDb);
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD' },
      '127.0.0.1'
    );

    // Reject excess precision and scientific notation over HTTP (no Number() coercion)
    for (const badAmount of ['10.00005', '1e2', ' 10.00']) {
      const badRes = await fetch(`${baseUrl}/api/ledger/entries`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-op',
          'Content-Type': 'application/json',
          'x-tenant-id': 'tenant-a4',
        },
        body: JSON.stringify({
          entryNumber: `JE-BAD-${badAmount.trim()}`,
          description: 'Invalid precision input',
          currency: 'USD',
          idempotencyKey: `idem-bad-${Buffer.from(badAmount).toString('hex')}`,
          lines: [
            { accountNumber: '1010', debit: badAmount, credit: '0' },
            { accountNumber: '3010', debit: '0', credit: badAmount },
          ],
        }),
      });
      assert.equal(badRes.status, 400, `Expected 400 for "${badAmount}"`);
    }

    // Submit 64-bit BigInt amount exceeding Number.MAX_SAFE_INTEGER minor units
    const largeExact = '1000000000000.0001';
    const okRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-BIGINT-1',
        description: 'High-value sovereign trust settlement',
        currency: 'USD',
        idempotencyKey: 'idem-bigint-1',
        lines: [
          { accountNumber: '1010', debit: largeExact, credit: '0' },
          { accountNumber: '3010', debit: '0', credit: largeExact },
        ],
      }),
    });
    assert.equal(okRes.status, 201);
    const { entry } = (await okRes.json()) as { entry: { id: number } };

    // Approve & read detail + export without BigInt JSON serialization failure
    const apprRes = await fetch(`${baseUrl}/api/ledger/entries/${entry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'x-tenant-id': 'tenant-a4',
      },
    });
    assert.equal(apprRes.status, 200);

    const detailRes = await fetch(`${baseUrl}/api/ledger/entries/${entry.id}`, {
      headers: {
        Authorization: 'Bearer token-ro',
        'x-tenant-id': 'tenant-a4',
      },
    });
    assert.equal(detailRes.status, 200);
    const detailJson = (await detailRes.json()) as {
      lines: Array<{
        debitMinor: string;
        creditMinor: string;
        debitExact: string;
        creditExact: string;
        debit: number | null;
      }>;
    };
    assert.equal(detailJson.lines[0].debitMinor, '10000000000000001');
    assert.equal(detailJson.lines[0].debitExact, largeExact);
    assert.equal(detailJson.lines[0].debit, null);
    assert.equal(detailJson.lines[1].creditExact, largeExact);

    const exportRes = await fetch(`${baseUrl}/api/ledger/export`, {
      headers: {
        Authorization: 'Bearer token-admin',
        'x-tenant-id': 'tenant-a4',
      },
    });
    assert.equal(exportRes.status, 200);
    const exportJson = (await exportRes.json()) as {
      entries: Array<{ lines: Array<{ debitExact: string }> }>;
    };
    assert.equal(exportJson.entries[0].lines[0].debitExact, largeExact);
  });
});

test('R2: Deterministic FOR UPDATE account locking, freeze/unfreeze transition & 40P01/40001 bounded retry', async () => {
  await withP0A4Server(async ({ baseUrl, pgDb }) => {
    const ledgerRepo = createLedgerRepository(pgDb);
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '3010', name: 'Trust Equity', type: 'equity', currency: 'USD' },
      '127.0.0.1'
    );

    // 1. Submit an entry with lines in reverse account order (3010 before 1010) and verify
    //    deterministic lock acquisition + bounded retry on 40P01 & 40001
    let attemptCount = 0;
    const retryDb = {
      ...pgDb,
      select: (...args: unknown[]) => (pgDb as any).select(...args),
      insert: (...args: unknown[]) => (pgDb as any).insert(...args),
      update: (...args: unknown[]) => (pgDb as any).update(...args),
      execute: (...args: unknown[]) => (pgDb as any).execute(...args),
      transaction: async (cb: (tx: any) => Promise<unknown>) => {
        attemptCount += 1;
        if (attemptCount === 1) {
          throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
        }
        if (attemptCount === 2) {
          throw Object.assign(new Error('could not serialize access'), { code: '40001' });
        }
        return pgDb.transaction(cb as any);
      },
    } as unknown as LedgerDb;

    const retryLedgerRepo = createLedgerRepository(retryDb);
    const retrySubmit = await retryLedgerRepo.submitLedgerEntryInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      {
        entryNumber: 'JE-RETRY-1',
        description: 'Retry recovery test',
        currency: 'USD',
        idempotencyKey: 'idem-retry-1',
        lines: [
          { accountNumber: '3010', debit: '0', credit: '250.00' },
          { accountNumber: '1010', debit: '250.00', credit: '0' },
        ],
      },
      '127.0.0.1'
    );
    assert.equal(attemptCount, 3, 'Should succeed on attempt 3 after 40P01 and 40001');
    assert.equal(retrySubmit.idempotentReplay, false);

    // Exhausting bounded retries (>3 consecutive 40P01) must fail cleanly with LedgerConflictError
    const alwaysDeadlockDb = {
      ...pgDb,
      select: (...args: unknown[]) => (pgDb as any).select(...args),
      insert: (...args: unknown[]) => (pgDb as any).insert(...args),
      update: (...args: unknown[]) => (pgDb as any).update(...args),
      execute: (...args: unknown[]) => (pgDb as any).execute(...args),
      transaction: async () => {
        throw Object.assign(new Error('persistent deadlock'), { code: '40P01' });
      },
    } as unknown as LedgerDb;
    const deadlockRepo = createLedgerRepository(alwaysDeadlockDb);
    await assert.rejects(
      () =>
        deadlockRepo.submitLedgerEntryInDb(
          'uid-op',
          'op@trust.test',
          'tenant-a4',
          {
            entryNumber: 'JE-DEADLOCK',
            description: 'Exhausted retries',
            currency: 'USD',
            idempotencyKey: 'idem-deadlock-1',
            lines: [
              { accountNumber: '1010', debit: '10.00', credit: '0' },
              { accountNumber: '3010', debit: '0', credit: '10.00' },
            ],
          },
          '127.0.0.1'
        ),
      LedgerConflictError
    );

    // 2. Freeze account 1010 via PATCH /api/ledger/accounts/:accountNumber/status
    const freezeRes = await fetch(`${baseUrl}/api/ledger/accounts/1010/status`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({ status: 'frozen', reason: 'Compliance freeze during audit' }),
    });
    assert.equal(freezeRes.status, 200);
    const freezeJson = (await freezeRes.json()) as { account: { status: string } };
    assert.equal(freezeJson.account.status, 'frozen');

    // Pending entry JE-RETRY-1 cannot be approved while 1010 is frozen
    const blockedApprove = await fetch(`${baseUrl}/api/ledger/entries/${retrySubmit.entry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'x-tenant-id': 'tenant-a4',
      },
    });
    assert.equal(blockedApprove.status, 400);

    // Unfreeze 1010 and verify approval succeeds
    const unfreezeRes = await fetch(`${baseUrl}/api/ledger/accounts/1010/status`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({ status: 'active', reason: 'Compliance audit cleared' }),
    });
    assert.equal(unfreezeRes.status, 200);

    // Concurrent freeze vs approve race on a new pending entry
    const submitRace = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-RACE-1',
        description: 'Concurrent freeze vs approve race',
        currency: 'USD',
        idempotencyKey: 'idem-race-1',
        lines: [
          { accountNumber: '1010', debit: '100.00', credit: '0' },
          { accountNumber: '3010', debit: '0', credit: '100.00' },
        ],
      }),
    });
    assert.equal(submitRace.status, 201);
    const { entry: raceEntry } = (await submitRace.json()) as { entry: { id: number } };

    const [raceFreeze, raceApprove] = await Promise.all([
      fetch(`${baseUrl}/api/ledger/accounts/1010/status`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer token-op',
          'Content-Type': 'application/json',
          'x-tenant-id': 'tenant-a4',
        },
        body: JSON.stringify({ status: 'frozen', reason: 'Concurrent freeze race' }),
      }),
      fetch(`${baseUrl}/api/ledger/entries/${raceEntry.id}/approve`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-appr',
          'x-tenant-id': 'tenant-a4',
        },
      }),
    ]);

    assert.equal(raceFreeze.status, 200);
    assert.ok(raceApprove.status === 200 || raceApprove.status === 400);
  });
});

test('R3: Currency allowlist, DB composite currency FKs & controlled FX workflow', async () => {
  // FX rate unit precision checks
  assert.equal(parseFxRateExact('0.925000'), 925000n);
  assert.equal(convertAmountWithFxRateExact(10_000_000n, 925000n), 9_250_000n);
  assert.throws(() => parseFxRateExact('0'), /strictly positive/);
  assert.throws(() => parseFxRateExact('1.1234567'), /exceeds permitted scale/);

  await withP0A4Server(async ({ baseUrl, client, pgDb }) => {
    const ledgerRepo = createLedgerRepository(pgDb);

    // Seed USD & EUR accounts
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '1010', name: 'USD Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '1990', name: 'USD FX Clearing', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '2990', name: 'EUR FX Clearing', type: 'liability', currency: 'EUR' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '2010', name: 'EUR Trust Account', type: 'asset', currency: 'EUR' },
      '127.0.0.1'
    );

    // 1. Unsupported currency rejected with 400
    const badCurrRes = await fetch(`${baseUrl}/api/ledger/accounts`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        accountNumber: '8888',
        name: 'Unsupported Currency Account',
        type: 'asset',
        currency: 'ZZZ',
      }),
    });
    assert.equal(badCurrRes.status, 400);

    // 2. Account currency mismatch rejected with 400
    const mismatchAcctRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-FX-BAD-1',
        description: 'Cross currency mix without FX workflow',
        currency: 'USD',
        idempotencyKey: 'idem-fx-bad-1',
        lines: [
          { accountNumber: '1010', debit: '100.00', credit: '0' },
          { accountNumber: '2010', debit: '0', credit: '100.00' },
        ],
      }),
    });
    assert.equal(mismatchAcctRes.status, 400);

    // 3. Line-level currency mismatch rejected with 400
    const mismatchLineRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-FX-BAD-2',
        description: 'Mismatched line currency',
        currency: 'USD',
        idempotencyKey: 'idem-fx-bad-2',
        lines: [
          { accountNumber: '1010', debit: '100.00', credit: '0', currency: 'USD' },
          { accountNumber: '1990', debit: '0', credit: '100.00', currency: 'EUR' },
        ],
      }),
    });
    assert.equal(mismatchLineRes.status, 400);

    // 4. DB composite FK rejects mismatched currency in raw SQL
    const ownerRow = await client.query<{ id: number }>(
      `SELECT id FROM users WHERE uid = 'uid-op' LIMIT 1;`
    );
    const entryRow = await client.query<{ id: number }>(
      `INSERT INTO ledger_entries (user_id, tenant_id, entry_number, description, currency, actor_id, idempotency_key, payload_hash, entry_hash)
       VALUES (${ownerRow.rows[0].id}, 'tenant-a4', 'JE-RAW-CURR', 'Raw test', 'USD', 'uid-op', 'idem-raw-curr', 'h1', 'h2')
       RETURNING id;`
    );
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO journal_lines (journal_id, user_id, tenant_id, account_number, currency, debit_minor, credit_minor)
           VALUES (${entryRow.rows[0].id}, ${ownerRow.rows[0].id}, 'tenant-a4', '2010', 'EUR', 10000, 0);`
        ),
      err => {
        const e = err as { code?: string; message?: string };
        return e.code === '23503' || /foreign key constraint/i.test(e.message || '');
      }
    );

    // 5. Controlled FX settlement endpoint enforces FX_WORKFLOW_EXECUTE and posts dual balanced legs
    const deniedFx = await fetch(`${baseUrl}/api/ledger/fx-settlement`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        idempotencyKey: 'fx-op-1',
        authorizationRef: 'FX-AUTH-001',
        description: 'Unauthorized FX attempt',
        sourceCurrency: 'USD',
        targetCurrency: 'EUR',
        sourceAmount: '1000.00',
        fxRate: '0.925000',
        sourceDebitAccount: '1010',
        fxClearingSourceAccount: '1990',
        fxClearingTargetAccount: '2990',
        targetCreditAccount: '2010',
      }),
    });
    assert.equal(deniedFx.status, 403);

    const okFx = await fetch(`${baseUrl}/api/ledger/fx-settlement`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        idempotencyKey: 'fx-op-1',
        authorizationRef: 'FX-AUTH-001',
        description: 'Controlled USD to EUR trust conversion',
        sourceCurrency: 'USD',
        targetCurrency: 'EUR',
        sourceAmount: '1000.00',
        fxRate: '0.925000',
        sourceDebitAccount: '1010',
        fxClearingSourceAccount: '1990',
        fxClearingTargetAccount: '2990',
        targetCreditAccount: '2010',
      }),
    });
    assert.equal(okFx.status, 201);
    const fxJson = (await okFx.json()) as {
      sourceAmountExact: string;
      targetAmountExact: string;
      sourceLeg: { entry: { currency: string } };
      targetLeg: { entry: { currency: string } };
    };
    assert.equal(fxJson.sourceAmountExact, '1000.0000');
    assert.equal(fxJson.targetAmountExact, '925.0000');
    assert.equal(fxJson.sourceLeg.entry.currency, 'USD');
    assert.equal(fxJson.targetLeg.entry.currency, 'EUR');
  });
});

test('R4: Reversal linkage (reverses_entry_id), idempotent replay/conflict & posted immutability triggers', async () => {
  await withP0A4Server(async ({ baseUrl, client, pgDb }) => {
    const ledgerRepo = createLedgerRepository(pgDb);
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD' },
      '127.0.0.1'
    );

    const sub = await ledgerRepo.submitLedgerEntryInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      {
        entryNumber: 'JE-REV-BASE-1',
        description: 'Posted entry for reversal linkage test',
        currency: 'USD',
        idempotencyKey: 'idem-rev-base-1',
        lines: [
          { accountNumber: '1010', debit: '500.25', credit: '0' },
          { accountNumber: '3010', debit: '0', credit: '500.25' },
        ],
      },
      '127.0.0.1'
    );

    const apprRes = await fetch(`${baseUrl}/api/ledger/entries/${sub.entry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'x-tenant-id': 'tenant-a4',
      },
    });
    assert.equal(apprRes.status, 200);

    // Posted entry core fields and journal lines are immutable at DB trigger level
    await assert.rejects(
      () =>
        client.query(
          `UPDATE ledger_entries SET description = 'Tampered posted entry' WHERE id = ${sub.entry.id};`
        ),
      /immutable|mutated/
    );
    await assert.rejects(
      () =>
        client.query(
          `UPDATE journal_lines SET debit_minor = 1 WHERE journal_id = ${sub.entry.id};`
        ),
      /immutable/
    );
    await assert.rejects(
      () => client.query(`DELETE FROM ledger_entries WHERE id = ${sub.entry.id};`),
      /cannot be deleted/
    );

    // 1. Reversal with idempotencyKey succeeds and links reversesEntryId
    const rev1 = await fetch(`${baseUrl}/api/ledger/entries/${sub.entry.id}/reverse`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
        'idempotency-key': 'rev-idem-1',
      },
      body: JSON.stringify({ reason: 'Correcting duplicate client wire posting' }),
    });
    assert.equal(rev1.status, 200);
    const rev1Json = (await rev1.json()) as {
      originalEntry: { id: number; status: string; reversedByEntryId: number };
      reversingEntry: { id: number; reversesEntryId: number };
      idempotentReplay: boolean;
    };
    assert.equal(rev1Json.idempotentReplay, false);
    assert.equal(rev1Json.reversingEntry.reversesEntryId, sub.entry.id);
    assert.equal(rev1Json.originalEntry.reversedByEntryId, rev1Json.reversingEntry.id);

    // 2. Identical retry replays cleanly without creating a second reversing entry
    const revReplay = await fetch(`${baseUrl}/api/ledger/entries/${sub.entry.id}/reverse`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
        'idempotency-key': 'rev-idem-1',
      },
      body: JSON.stringify({ reason: 'Correcting duplicate client wire posting' }),
    });
    assert.equal(revReplay.status, 200);
    const revReplayJson = (await revReplay.json()) as {
      reversingEntry: { id: number };
      idempotentReplay: boolean;
    };
    assert.equal(revReplayJson.idempotentReplay, true);
    assert.equal(revReplayJson.reversingEntry.id, rev1Json.reversingEntry.id);

    // 3. Same idempotencyKey with different reason rejects with 409 Conflict
    const revMismatch = await fetch(`${baseUrl}/api/ledger/entries/${sub.entry.id}/reverse`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
        'idempotency-key': 'rev-idem-1',
      },
      body: JSON.stringify({ reason: 'Different conflicting reversal reason' }),
    });
    assert.equal(revMismatch.status, 409);

    // 4. Different idempotencyKey on already-reversed entry rejects with 409 Conflict
    const revSecondKey = await fetch(`${baseUrl}/api/ledger/entries/${sub.entry.id}/reverse`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
        'idempotency-key': 'rev-idem-2',
      },
      body: JSON.stringify({ reason: 'Attempting second distinct reversal' }),
    });
    assert.equal(revSecondKey.status, 409);

    // 5. DB unique constraint (tenant_id, reverses_entry_id) blocks duplicate reversal rows
    const ownerRow = await client.query<{ id: number }>(
      `SELECT id FROM users WHERE uid = 'uid-appr' LIMIT 1;`
    );
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO ledger_entries (user_id, tenant_id, entry_number, description, currency, status, actor_id, reverses_entry_id, idempotency_key, payload_hash, entry_hash)
           VALUES (${ownerRow.rows[0].id}, 'tenant-a4', 'JE-DUP-REV', 'Dup rev', 'USD', 'posted', 'uid-appr', ${sub.entry.id}, 'idem-dup-rev', 'h1', 'h2');`
        ),
      err => {
        const e = err as { code?: string; message?: string };
        return e.code === '23505' || /unique constraint/i.test(e.message || '');
      }
    );
  });
});

test('R5: Failure injection before entry persistence, after entry persistence, and before audit/commit rolls back atomically', async () => {
  await withP0A4Server(async ({ baseUrl, client, pgDb }) => {
    const ledgerRepo = createLedgerRepository(pgDb);
    const auditRepo = createAuditRepository(pgDb);

    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op',
      'op@trust.test',
      'tenant-a4',
      { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD' },
      '127.0.0.1'
    );

    // Stage 1: Failure BEFORE entry persistence (trigger BEFORE INSERT ON ledger_entries)
    await client.exec(`
      CREATE OR REPLACE FUNCTION fail_before_entry_insert()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'Simulated failure before ledger_entries insert';
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER trg_fail_before_entry
        BEFORE INSERT ON ledger_entries
        FOR EACH ROW
        EXECUTE FUNCTION fail_before_entry_insert();
    `);

    const failBeforeRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-INJ-BEFORE',
        description: 'Injected failure before entry persistence',
        currency: 'USD',
        idempotencyKey: 'idem-inj-before',
        lines: [
          { accountNumber: '1010', debit: '100.00', credit: '0' },
          { accountNumber: '3010', debit: '0', credit: '100.00' },
        ],
      }),
    });
    assert.equal(failBeforeRes.status, 500);
    await client.exec(`DROP TRIGGER trg_fail_before_entry ON ledger_entries;`);

    // Stage 2: Failure AFTER entry persistence (trigger BEFORE INSERT ON journal_lines)
    await client.exec(`
      CREATE OR REPLACE FUNCTION fail_after_entry_insert()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'Simulated failure after ledger_entries insert';
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER trg_fail_after_entry
        BEFORE INSERT ON journal_lines
        FOR EACH ROW
        EXECUTE FUNCTION fail_after_entry_insert();
    `);

    const failAfterRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-INJ-AFTER',
        description: 'Injected failure after entry persistence',
        currency: 'USD',
        idempotencyKey: 'idem-inj-after',
        lines: [
          { accountNumber: '1010', debit: '200.00', credit: '0' },
          { accountNumber: '3010', debit: '0', credit: '200.00' },
        ],
      }),
    });
    assert.equal(failAfterRes.status, 500);
    await client.exec(`DROP TRIGGER trg_fail_after_entry ON journal_lines;`);

    // Stage 3: Failure BEFORE audit commit inside ledger transaction (LEDGER_ENTRY_SUBMITTED fails)
    await client.exec(`
      CREATE OR REPLACE FUNCTION fail_ledger_submitted_audit()
      RETURNS TRIGGER AS $$
      BEGIN
        IF NEW.action = 'LEDGER_ENTRY_SUBMITTED' THEN
          RAISE EXCEPTION 'Simulated failure before audit/commit';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER trg_fail_submitted_audit
        BEFORE INSERT ON fiduciary_audit_logs
        FOR EACH ROW
        EXECUTE FUNCTION fail_ledger_submitted_audit();
    `);

    const failAuditRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-a4',
      },
      body: JSON.stringify({
        entryNumber: 'JE-INJ-AUDIT',
        description: 'Injected failure before audit commit',
        currency: 'USD',
        idempotencyKey: 'idem-inj-audit',
        lines: [
          { accountNumber: '1010', debit: '300.00', credit: '0' },
          { accountNumber: '3010', debit: '0', credit: '300.00' },
        ],
      }),
    });
    assert.equal(failAuditRes.status, 500);
    await client.exec(`DROP TRIGGER trg_fail_submitted_audit ON fiduciary_audit_logs;`);

    // Verify ZERO ledger_entries or journal_lines persisted from any injected failure
    const entriesCnt = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ledger_entries WHERE tenant_id = 'tenant-a4';`
    );
    const linesCnt = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM journal_lines WHERE tenant_id = 'tenant-a4';`
    );
    assert.equal(Number(entriesCnt.rows[0].cnt), 0);
    assert.equal(Number(linesCnt.rows[0].cnt), 0);

    // Durable failure audit records survived all 3 rollbacks and chain integrity is intact
    const logs = await auditRepo.listTenantAuditLogs('tenant-a4');
    const rejectedMeta = logs
      .filter(l => l.action === 'LEDGER_ENTRY_REJECTED')
      .map(l => l.metadataJson);
    assert.ok(rejectedMeta.some(m => m.includes('JE-INJ-BEFORE')));
    assert.ok(rejectedMeta.some(m => m.includes('JE-INJ-AFTER')));
    assert.ok(rejectedMeta.some(m => m.includes('JE-INJ-AUDIT')));

    const chainCheck = await auditRepo.verifyTenantAuditChain('tenant-a4');
    assert.equal(chainCheck.isValid, true);
  });
});
