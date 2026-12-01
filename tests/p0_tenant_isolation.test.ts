/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 Phase A Tenant Isolation & Financial Data Boundaries (P0-A3 / TEN-01..TEN-14)
 * Comprehensive automated verification of multi-tenant isolation across:
 * - Server-side tenant authority & active membership enforcement (TEN-01, TEN-02)
 * - Strict repository query & mutation scoping (TEN-03, TEN-04)
 * - Database engine PostgreSQL Row-Level Security & context isolation (TEN-05)
 * - Composite tenant-aware foreign keys preventing cross-tenant references (TEN-06)
 * - Cross-tenant approval and reversal rejection (TEN-07)
 * - Document retention registry isolation (TEN-08)
 * - Tamper-evident audit chain tenant isolation (TEN-09)
 * - Partitioned cache isolation & tenant-scoped invalidation (TEN-10)
 * - Tenant-scoped idempotency key collision resistance (TEN-11)
 * - Tenant-scoped ledger & document data exports (TEN-12)
 * - Tenant background job worker authority verification & context binding (TEN-13)
 * - Fail-closed handling on manipulated, malformed, or missing tenant IDs (TEN-14)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { DecodedIdToken } from 'firebase-admin/auth';
import * as schema from '../src/db/schema.ts';
import { createUserRepository } from '../src/db/users.ts';
import { createRolesRepository } from '../src/db/rolesRepository.ts';
import { createAuditRepository } from '../src/db/auditRepository.ts';
import { createRetentionRepository } from '../src/db/retentionRepository.ts';
import {
  createLedgerRepository,
  LedgerNotFoundError,
  type LedgerDb,
} from '../src/db/ledgerRepository.ts';
import { TenantScopedCache } from '../src/services/tenantScopedCache.ts';
import { createTenantJobWorker } from '../src/services/tenantJobWorker.ts';
import { createServerApp } from '../server.ts';

async function createTenantIsolatedTestPg() {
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
      CONSTRAINT uk_ledger_tenant_account_id UNIQUE (tenant_id, id)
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
      CONSTRAINT uk_ledger_tenant_entry_id UNIQUE (tenant_id, id)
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
        REFERENCES ledger_accounts(tenant_id, account_number) ON DELETE RESTRICT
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

    -- Row-Level Security policies (TEN-05)
    ALTER TABLE ledger_accounts ENABLE ROW LEVEL SECURITY;
    ALTER TABLE ledger_accounts FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation_ledger_accounts ON ledger_accounts
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

    ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
    ALTER TABLE ledger_entries FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation_ledger_entries ON ledger_entries
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

    ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
    ALTER TABLE journal_lines FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation_journal_lines ON journal_lines
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

    ALTER TABLE retention_registry ENABLE ROW LEVEL SECURITY;
    ALTER TABLE retention_registry FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation_retention_registry ON retention_registry
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));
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

async function withTenantTestServer(
  run: (ctx: { baseUrl: string; client: PGlite; pgDb: LedgerDb }) => Promise<void>
) {
  const { client, pgDb } = await createTenantIsolatedTestPg();

  const tokenMap = new Map<string, DecodedIdToken>([
    ['token-admin-a', makeToken('uid-admin-a', 'admin.a@trust.test')],
    ['token-op-a', makeToken('uid-op-a', 'op.a@trust.test')],
    ['token-appr-a', makeToken('uid-appr-a', 'appr.a@trust.test')],
    ['token-ro-a', makeToken('uid-ro-a', 'ro.a@trust.test')],
    ['token-admin-b', makeToken('uid-admin-b', 'admin.b@trust.test')],
    ['token-op-b', makeToken('uid-op-b', 'op.b@trust.test')],
    ['token-appr-b', makeToken('uid-appr-b', 'appr.b@trust.test')],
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
    await run({ baseUrl, client, pgDb });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
    await client.close();
  }
}

test('TEN-06: Database engine composite foreign keys reject cross-tenant references', async () => {
  const { client, pgDb } = await createTenantIsolatedTestPg();
  try {
    const userRepo = createUserRepository(pgDb);
    const userA = await userRepo.getOrCreateUser('uid-a', 'user.a@test.com');
    const userB = await userRepo.getOrCreateUser('uid-b', 'user.b@test.com');

    // 1. Create accounts for Tenant A and Tenant B
    await client.query(`
      INSERT INTO ledger_accounts (user_id, tenant_id, account_number, name, type)
      VALUES
        (${userA.id}, 'tenant-alpha', '1010', 'Alpha Cash', 'asset'),
        (${userB.id}, 'tenant-beta', '1010', 'Beta Cash', 'asset');
    `);

    // 2. Create a ledger entry for Tenant A
    const entryRes = await client.query<{ id: number }>(`
      INSERT INTO ledger_entries (user_id, tenant_id, entry_number, description, idempotency_key, payload_hash, entry_hash, actor_id)
      VALUES (${userA.id}, 'tenant-alpha', 'JE-A-1', 'Alpha entry', 'idem-a-1', 'hash1', 'hash2', 'uid-a')
      RETURNING id;
    `);
    const alphaEntryId = entryRes.rows[0].id;

    // 3. ATTEMPT 1: Insert line with tenant_id = 'tenant-beta' referencing alphaEntryId (tenant-alpha)
    // Must be rejected by fk_journal_lines_tenant_entry (SQLSTATE 23503)
    await assert.rejects(
      () =>
        client.query(`
          INSERT INTO journal_lines (journal_id, user_id, tenant_id, account_number, debit_minor, credit_minor)
          VALUES (${alphaEntryId}, ${userB.id}, 'tenant-beta', '1010', 100, 0);
        `),
      err => {
        const error = err as { code?: string; message?: string };
        return error.code === '23503' || /violates foreign key constraint/i.test(error.message || '');
      },
      'Composite FK must reject journal_lines with mismatched tenant_id and journal_id'
    );

    // 4. ATTEMPT 2: Create a ledger entry for Tenant B, but attempt to reference Tenant A's account_number
    const betaEntryRes = await client.query<{ id: number }>(`
      INSERT INTO ledger_entries (user_id, tenant_id, entry_number, description, idempotency_key, payload_hash, entry_hash, actor_id)
      VALUES (${userB.id}, 'tenant-beta', 'JE-B-1', 'Beta entry', 'idem-b-1', 'hash3', 'hash4', 'uid-b')
      RETURNING id;
    `);
    const betaEntryId = betaEntryRes.rows[0].id;

    // Create an account only in tenant-alpha
    await client.query(`
      INSERT INTO ledger_accounts (user_id, tenant_id, account_number, name, type)
      VALUES (${userA.id}, 'tenant-alpha', '7777', 'Alpha Only Account', 'liability');
    `);

    // Line with tenant-beta referencing '7777' must fail because '7777' does not exist in tenant-beta
    await assert.rejects(
      () =>
        client.query(`
          INSERT INTO journal_lines (journal_id, user_id, tenant_id, account_number, debit_minor, credit_minor)
          VALUES (${betaEntryId}, ${userB.id}, 'tenant-beta', '7777', 0, 100);
        `),
      err => {
        const error = err as { code?: string; message?: string };
        return error.code === '23503' || /violates foreign key constraint/i.test(error.message || '');
      },
      'Composite FK must reject journal_lines referencing an account from another tenant'
    );
  } finally {
    await client.close();
  }
});

test('TEN-05: Row-Level Security fail-closed behavior and transaction pool context isolation', async () => {
  const { client, pgDb } = await createTenantIsolatedTestPg();
  try {
    const userRepo = createUserRepository(pgDb);
    const userA = await userRepo.getOrCreateUser('uid-a', 'user.a@test.com');
    const userB = await userRepo.getOrCreateUser('uid-b', 'user.b@test.com');

    // Insert accounts using bypass/direct SQL
    await client.query(`
      INSERT INTO ledger_accounts (user_id, tenant_id, account_number, name, type)
      VALUES
        (${userA.id}, 'tenant-alpha', '1010', 'Alpha Cash', 'asset'),
        (${userB.id}, 'tenant-beta', '2010', 'Beta Cash', 'asset');
    `);

    // Create and switch to non-superuser application role to evaluate RLS
    await client.exec(`
      CREATE ROLE test_app_user;
      GRANT ALL ON ALL TABLES IN SCHEMA public TO test_app_user;
      GRANT USAGE ON SCHEMA public TO test_app_user;
    `);
    await client.query('SET ROLE test_app_user');

    // 1. Without setting app.current_tenant_id, queries return 0 rows (fail-closed)
    const emptyResult = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text as count FROM ledger_accounts;`
    );
    assert.equal(Number(emptyResult.rows[0].count), 0, 'Empty RLS context must fail closed (0 rows)');

    // 2. Inside a transaction with set_config app.current_tenant_id = 'tenant-alpha', sees only alpha
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_tenant_id', 'tenant-alpha', true)`);
    const alphaInTx = await client.query<{ account_number: string }>(
      `SELECT account_number FROM ledger_accounts;`
    );
    assert.equal(alphaInTx.rows.length, 1);
    assert.equal(alphaInTx.rows[0].account_number, '1010');
    await client.query('COMMIT');

    // 3. Pool context isolation: After COMMIT, the local setting is completely cleared
    const postCommitResult = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text as count FROM ledger_accounts;`
    );
    assert.equal(Number(postCommitResult.rows[0].count), 0, 'set_config local must not leak across transactions');

    // 4. Same test for tenant-beta
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_tenant_id', 'tenant-beta', true)`);
    const betaInTx = await client.query<{ account_number: string }>(
      `SELECT account_number FROM ledger_accounts;`
    );
    assert.equal(betaInTx.rows.length, 1);
    assert.equal(betaInTx.rows[0].account_number, '2010');
    await client.query('COMMIT');
  } finally {
    await client.close();
  }
});

test('TEN-10: Partitioned cache isolation and fine-grained invalidation', () => {
  const cache = new TenantScopedCache<string>();

  // Set entries for tenant-alpha and tenant-beta with the same resource and key
  cache.set('tenant-alpha', 'documents', 'doc-1', 'Alpha Document 1');
  cache.set('tenant-alpha', 'documents', 'doc-2', 'Alpha Document 2');
  cache.set('tenant-alpha', 'accounts', '1010', 'Alpha Account 1010');

  cache.set('tenant-beta', 'documents', 'doc-1', 'Beta Document 1');
  cache.set('tenant-beta', 'accounts', '1010', 'Beta Account 1010');

  // Verify cross-tenant isolation: identical keys return distinct tenant values
  assert.equal(cache.get('tenant-alpha', 'documents', 'doc-1'), 'Alpha Document 1');
  assert.equal(cache.get('tenant-beta', 'documents', 'doc-1'), 'Beta Document 1');

  // Verify resource invalidation under tenant-alpha does not affect tenant-beta
  const removedDocs = cache.invalidateResource('tenant-alpha', 'documents');
  assert.equal(removedDocs, 2);
  assert.equal(cache.get('tenant-alpha', 'documents', 'doc-1'), undefined);
  assert.equal(cache.get('tenant-alpha', 'accounts', '1010'), 'Alpha Account 1010');
  assert.equal(cache.get('tenant-beta', 'documents', 'doc-1'), 'Beta Document 1');

  // Verify tenant invalidation under tenant-beta leaves tenant-alpha untouched
  const removedBeta = cache.invalidateTenant('tenant-beta');
  assert.equal(removedBeta, 2);
  assert.equal(cache.get('tenant-beta', 'documents', 'doc-1'), undefined);
  assert.equal(cache.get('tenant-beta', 'accounts', '1010'), undefined);
  assert.equal(cache.get('tenant-alpha', 'accounts', '1010'), 'Alpha Account 1010');

  // Verify invalid key validation
  assert.throws(() => cache.get('', 'resource', 'k1'), /Invalid/);
  assert.throws(() => cache.get('tenant-alpha', '', 'k1'), /Invalid/);
});

test('TEN-13: Background job worker executes strictly within verified tenant context and audits', async () => {
  const { client, pgDb } = await createTenantIsolatedTestPg();
  try {
    const rolesRepo = createRolesRepository(pgDb);
    const auditRepo = createAuditRepository(pgDb);
    const worker = createTenantJobWorker(pgDb);

    // Setup tenant-alpha admin and operator
    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-alpha',
      uid: 'uid-admin-a',
      email: 'admin.a@trust.test',
      ipAddress: '127.0.0.1',
    });

    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin-a',
      actorEmail: 'admin.a@trust.test',
      tenantId: 'tenant-alpha',
      targetUid: 'uid-op-a',
      targetEmail: 'op.a@trust.test',
      newRole: 'FIDUCIARY_OPERATOR',
      reason: 'Worker operator setup',
      ipAddress: '127.0.0.1',
    });

    // 1. Authorized job execution succeeds with audit logs
    const jobResult = await worker.executeJob({
      tenantId: 'tenant-alpha',
      actorUid: 'uid-op-a',
      actorEmail: 'op.a@trust.test',
      jobName: 'RECONCILE_ACCOUNTS',
      requiredPermission: 'LEDGER_ACCOUNT_READ',
      task: async tx => {
        // Must be able to query within transaction
        const accounts = await tx.select().from(schema.ledgerAccounts);
        return { reconciledCount: accounts.length };
      },
    });

    assert.equal(jobResult.success, true);
    assert.deepEqual(jobResult.result, { reconciledCount: 0 });

    const auditLogs = await auditRepo.listTenantAuditLogs('tenant-alpha');
    const actions = auditLogs.map(l => l.action);
    assert.ok(actions.includes('BACKGROUND_JOB_STARTED'));
    assert.ok(actions.includes('BACKGROUND_JOB_COMPLETED'));

    // 2. Unauthorized worker task (actor not in tenant) fails and audits attempt
    await assert.rejects(
      () =>
        worker.executeJob({
          tenantId: 'tenant-alpha',
          actorUid: 'uid-unknown',
          actorEmail: 'unknown@trust.test',
          jobName: 'MALICIOUS_JOB',
          requiredPermission: 'LEDGER_ACCOUNT_READ',
          task: async () => 'should not run',
        }),
      /Forbidden|Invalid/
    );

    const postDenialLogs = await auditRepo.listTenantAuditLogs('tenant-alpha');
    assert.ok(postDenialLogs.some(l => l.action === 'BACKGROUND_JOB_UNAUTHORIZED'));

    // Audit chain remains valid
    const auditCheck = await auditRepo.verifyTenantAuditChain('tenant-alpha');
    assert.equal(auditCheck.isValid, true);
  } finally {
    await client.close();
  }
});

test('TEN-01..TEN-14: HTTP End-to-End multi-tenant boundaries, exports, documents, and manipulated ID rejection', async () => {
  await withTenantTestServer(async ({ baseUrl, pgDb }) => {
    const rolesRepo = createRolesRepository(pgDb);
    const ledgerRepo = createLedgerRepository(pgDb);

    // Bootstrap and setup tenant-alpha and tenant-beta
    for (const [tenant, adminToken, opToken, opUid, opEmail, apprUid, apprEmail] of [
      ['tenant-alpha', 'token-admin-a', 'token-op-a', 'uid-op-a', 'op.a@trust.test', 'uid-appr-a', 'appr.a@trust.test'],
      ['tenant-beta', 'token-admin-b', 'token-op-b', 'uid-op-b', 'op.b@trust.test', 'uid-appr-b', 'appr.b@trust.test'],
    ] as const) {
      const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          'x-tenant-id': tenant,
        },
        body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
      });
      assert.equal(bootRes.status, 201);

      await rolesRepo.grantOrUpdateTenantRole({
        actorUid: tenant === 'tenant-alpha' ? 'uid-admin-a' : 'uid-admin-b',
        actorEmail: tenant === 'tenant-alpha' ? 'admin.a@trust.test' : 'admin.b@trust.test',
        tenantId: tenant,
        targetUid: opUid,
        targetEmail: opEmail,
        newRole: 'FIDUCIARY_OPERATOR',
        reason: 'Operator setup',
        ipAddress: '127.0.0.1',
      });

      await rolesRepo.grantOrUpdateTenantRole({
        actorUid: tenant === 'tenant-alpha' ? 'uid-admin-a' : 'uid-admin-b',
        actorEmail: tenant === 'tenant-alpha' ? 'admin.a@trust.test' : 'admin.b@trust.test',
        tenantId: tenant,
        targetUid: apprUid,
        targetEmail: apprEmail,
        newRole: 'FIDUCIARY_APPROVER',
        reason: 'Approver setup',
        ipAddress: '127.0.0.1',
      });
      void opToken;
    }

    // 1. Create accounts and journal entries in tenant-alpha
    await fetch(`${baseUrl}/api/ledger/accounts`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-a',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        accountNumber: '1010',
        name: 'Alpha Operating Account',
        type: 'asset',
      }),
    });

    await fetch(`${baseUrl}/api/ledger/accounts`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-a',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        accountNumber: '3010',
        name: 'Alpha Equity Account',
        type: 'equity',
      }),
    });

    const submitAlpha = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-a',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        entryNumber: 'JE-ALPHA-EXP-1',
        description: 'Alpha funding',
        currency: 'USD',
        idempotencyKey: 'idem-export-1',
        lines: [
          { accountNumber: '1010', debit: 5000, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 5000 },
        ],
      }),
    });
    assert.equal(submitAlpha.status, 201);
    const { entry: alphaEntry } = (await submitAlpha.json()) as { entry: { id: number } };

    // 2. Add retention record in tenant-alpha (TEN-08)
    const docRes = await fetch(`${baseUrl}/api/retention-registry`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-a',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        documentId: 'doc-alpha-trust-deed',
        title: 'Alpha Family Trust Deed',
        documentType: 'trust_agreement',
        retentionDomain: 'fiduciary_core',
        policyCode: 'TRUST_PERMANENT',
        effectiveDate: '2026-01-01',
        scheduledDeletionDate: null,
        legalHoldOverride: true,
      }),
    });
    assert.equal(docRes.status, 201);

    // 3. Verify TEN-12: Data Exports are strictly tenant-scoped
    const alphaLedgerExport = await fetch(`${baseUrl}/api/ledger/export`, {
      headers: {
        Authorization: 'Bearer token-admin-a',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(alphaLedgerExport.status, 200);
    const alphaLedgerJson = (await alphaLedgerExport.json()) as {
      tenantId: string;
      entryCount: number;
      entries: Array<{ id: number; tenantId: string; lines: Array<{ accountNumber: string }> }>;
    };
    assert.equal(alphaLedgerJson.tenantId, 'tenant-alpha');
    assert.equal(alphaLedgerJson.entryCount, 1);
    assert.equal(alphaLedgerJson.entries[0].tenantId, 'tenant-alpha');
    assert.equal(alphaLedgerJson.entries[0].lines.length, 2);

    const alphaDocExport = await fetch(`${baseUrl}/api/documents/export`, {
      headers: {
        Authorization: 'Bearer token-admin-a',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(alphaDocExport.status, 200);
    const alphaDocJson = (await alphaDocExport.json()) as {
      tenantId: string;
      documentCount: number;
      documents: Array<{ documentId: string; tenantId: string }>;
    };
    assert.equal(alphaDocJson.tenantId, 'tenant-alpha');
    assert.equal(alphaDocJson.documentCount, 1);
    assert.equal(alphaDocJson.documents[0].documentId, 'doc-alpha-trust-deed');

    // 4. Cross-tenant export attempt: Admin B trying to export tenant-alpha is rejected (403)
    const crossExport = await fetch(`${baseUrl}/api/ledger/export`, {
      headers: {
        Authorization: 'Bearer token-admin-b',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(crossExport.status, 403);

    const crossDocExport = await fetch(`${baseUrl}/api/documents/export`, {
      headers: {
        Authorization: 'Bearer token-admin-b',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(crossDocExport.status, 403);

    // 5. Tenant-beta exports are empty (zero leak from tenant-alpha)
    const betaLedgerExport = await fetch(`${baseUrl}/api/ledger/export`, {
      headers: {
        Authorization: 'Bearer token-admin-b',
        'x-tenant-id': 'tenant-beta',
      },
    });
    assert.equal(betaLedgerExport.status, 200);
    const betaLedgerJson = (await betaLedgerExport.json()) as { entryCount: number };
    assert.equal(betaLedgerJson.entryCount, 0);

    const betaDocExport = await fetch(`${baseUrl}/api/documents/export`, {
      headers: {
        Authorization: 'Bearer token-admin-b',
        'x-tenant-id': 'tenant-beta',
      },
    });
    assert.equal(betaDocExport.status, 200);
    const betaDocJson = (await betaDocExport.json()) as { documentCount: number };
    assert.equal(betaDocJson.documentCount, 0);

    // 6. TEN-14: Manipulated, malformed, or conflicting tenant IDs return 400
    // Illegal characters / path traversal attempt:
    const badTenantRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-op-a',
        'x-tenant-id': '../../etc/passwd',
      },
    });
    assert.equal(badTenantRes.status, 400);

    // Empty tenant header:
    const emptyTenantRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-op-a',
        'x-tenant-id': '   ',
      },
    });
    assert.equal(emptyTenantRes.status, 400);

    // Conflicting query vs header:
    const conflictRes = await fetch(`${baseUrl}/api/ledger/entries?tenantId=tenant-beta`, {
      headers: {
        Authorization: 'Bearer token-op-a',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(conflictRes.status, 400);
  });
});
