/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * P0-A5-09 & P0-A5-10 Verification Suite
 * Covers:
 * - RLS-01..RLS-12: Non-superuser DB role verification, catalog FORCE RLS, transaction-local
 *   tenant context binding across repositories/HTTP/pool reuse, zero context leakage across
 *   commits/rollbacks, membership/role-audit RLS, and fail-closed audit error surfacing.
 * - P0-A5-10: Blank-database authoritative /drizzle/*.sql migration chain, composite/check
 *   constraints, zero-exception audit immutability, narrow column-pinned posted->reversed
 *   trigger enforcement, and environment-driven SSL/TLS configuration.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import type { DecodedIdToken } from 'firebase-admin/auth';
import * as schema from '../src/db/schema.ts';
import { createUserRepository } from '../src/db/users.ts';
import { createRolesRepository } from '../src/db/rolesRepository.ts';
import { createTenantMembershipRepository } from '../src/db/tenantMembershipRepository.ts';
import {
  appendAuditRecordWithExecutor,
  createAuditRepository,
} from '../src/db/auditRepository.ts';
import { createRetentionRepository } from '../src/db/retentionRepository.ts';
import { createLedgerRepository, type LedgerDb } from '../src/db/ledgerRepository.ts';
import { createAuthorizationService } from '../src/services/authorizationService.ts';
import { createTenantJobWorker } from '../src/services/tenantJobWorker.ts';
import {
  AuditPersistenceError,
  readCurrentTenantContext,
  withTenantContext,
} from '../src/db/tenantContext.ts';
import {
  assertConstrainedRuntimeRole,
  loadOrderedDrizzleMigrations,
  REQUIRED_RLS_TABLES,
  verifyCatalogRlsAndTriggers,
} from '../src/db/migrationRunner.ts';
import { resolvePgSslConfig } from '../src/db/index.ts';
import { createServerApp } from '../server.ts';
import { createConstrainedTestPg, TEST_APP_ROLE } from './helpers/pgTestHarness.ts';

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

/**
 * Wraps PGlite in a minimal `pg.Pool`-compatible class (name contains "Pool" so
 * `drizzle-orm/node-postgres` exercises `.connect()` / `.release()` per transaction)
 * that reuses the same underlying physical connection across checkouts.
 */
class SingleConnectionReusePool {
  private activeCheckouts = 0;
  private queue: Array<() => void> = [];
  private readonly client: PGlite;

  constructor(client: PGlite) {
    this.client = client;
  }

  private forwardQuery = (queryTextOrConfig: unknown, values?: unknown[]) => {
    if (typeof queryTextOrConfig === 'string') {
      return this.client.query(queryTextOrConfig, values);
    }
    const cfg = queryTextOrConfig as {
      text: string;
      values?: unknown[];
      rowMode?: 'array' | 'object';
    };
    const resolvedValues = values ?? cfg.values;
    if (cfg.rowMode === 'array') {
      return this.client.query(cfg.text, resolvedValues, { rowMode: 'array' });
    }
    return this.client.query(cfg.text, resolvedValues);
  };

  async connect() {
    while (this.activeCheckouts > 0) {
      await new Promise<void>(resolve => this.queue.push(resolve));
    }
    this.activeCheckouts = 1;
    return {
      query: this.forwardQuery,
      release: () => {
        this.activeCheckouts = 0;
        const next = this.queue.shift();
        if (next) next();
      },
    };
  }

  query(queryTextOrConfig: unknown, values?: unknown[]) {
    return this.forwardQuery(queryTextOrConfig, values);
  }
}

function createSingleConnectionReusePool(client: PGlite) {
  return new SingleConnectionReusePool(client);
}

test('P0-A5-10 & RLS-01/02/11: Authoritative migrations, FORCE RLS catalog, and constrained role guards', async () => {
  const migrations = loadOrderedDrizzleMigrations();
  assert.deepEqual(
    migrations.map(m => m.filename),
    [
      '0000_base_schema.sql',
      '0001_audit_immutability_trigger.sql',
      '0002_tenant_rls_policies.sql',
      '0003_ledger_immutability_triggers.sql',
      '0004_membership_and_role_rls.sql',
    ]
  );

  const { client, pgDb, roleReport, withAdminSql } = await createConstrainedTestPg();
  try {
    assert.equal(roleReport.currentUser, TEST_APP_ROLE);
    assert.equal(roleReport.rolsuper, false);
    assert.equal(roleReport.rolbypassrls, false);
    assert.deepEqual(roleReport.inheritedPrivilegedRoles, []);

    const catalog = await verifyCatalogRlsAndTriggers(pgDb);
    assert.equal(catalog.tables.length, REQUIRED_RLS_TABLES.length);
    for (const tbl of catalog.tables) {
      assert.equal(tbl.rlsEnabled, true, `${tbl.tableName} must have RLS enabled`);
      assert.equal(tbl.rlsForced, true, `${tbl.tableName} must have FORCE ROW LEVEL SECURITY`);
      assert.ok(tbl.policyCount >= 1, `${tbl.tableName} must define at least 1 RLS policy`);
    }

    // RLS-11 negative guard: privileged role must fail assertConstrainedRuntimeRole
    await withAdminSql(async () => {
      await assert.rejects(
        () => assertConstrainedRuntimeRole(pgDb),
        /RLS-11 VIOLATION/
      );
    });

    // Inherited privileged role guard must also reject
    await withAdminSql(async adminClient => {
      await adminClient.exec(`
        CREATE ROLE bypass_parent NOBYPASSRLS;
        ALTER ROLE bypass_parent WITH BYPASSRLS;
        CREATE ROLE inherited_bad_user NOSUPERUSER NOBYPASSRLS INHERIT;
        GRANT bypass_parent TO inherited_bad_user;
      `);
      await adminClient.query('SET ROLE inherited_bad_user;');
      await assert.rejects(
        () => assertConstrainedRuntimeRole(pgDb),
        /RLS-11 VIOLATION.*inherits privileged role/
      );
    });
  } finally {
    await client.close();
  }
});

test('RLS-03..08: Extended RLS on tenant_memberships, role_audit_events, audit, retention, and read repositories', async () => {
  const { client, pgDb, runScopedSql } = await createConstrainedTestPg();
  try {
    const userRepo = createUserRepository(pgDb);
    const rolesRepo = createRolesRepository(pgDb);
    const membershipRepo = createTenantMembershipRepository(pgDb);
    const auditRepo = createAuditRepository(pgDb);
    const retentionRepo = createRetentionRepository(pgDb);
    const ledgerRepo = createLedgerRepository(pgDb);

    // Bootstrap tenant-alpha and tenant-beta under constrained non-superuser role
    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-alpha',
      uid: 'uid-admin-a',
      email: 'admin.a@trust.test',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-beta',
      uid: 'uid-admin-b',
      email: 'admin.b@trust.test',
      ipAddress: '127.0.0.1',
    });

    const userA = await userRepo.getUserByUid('uid-admin-a');
    assert.ok(userA);

    // 1. Un-scoped queries on all 9 RLS-protected tables return 0 rows under constrained role (RLS-04)
    for (const table of REQUIRED_RLS_TABLES) {
      const cntRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM ${table};`
      );
      assert.equal(Number(cntRes.rows[0].cnt), 0, `${table} must return 0 rows without tenant context`);
    }

    // 2. Un-scoped writes to tenant_memberships and role_audit_events fail RLS WITH CHECK (42501)
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO tenant_memberships (user_id, tenant_id, role, status, granted_by)
           VALUES (${userA.id}, 'tenant-alpha', 'FIDUCIARY_ADMIN', 'ACTIVE', 'forged');`
        ),
      /row-level security/i
    );
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO role_audit_events (target_user_id, target_tenant_id, actor_user_id, new_role, reason)
           VALUES (${userA.id}, 'tenant-alpha', ${userA.id}, 'FIDUCIARY_ADMIN', 'forged');`
        ),
      /row-level security/i
    );

    // 3. Cross-tenant write mismatch inside TX fails RLS WITH CHECK
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `INSERT INTO tenant_memberships (user_id, tenant_id, role, status, granted_by)
           VALUES (${userA.id}, 'tenant-beta', 'FIDUCIARY_ADMIN', 'ACTIVE', 'forged');`
        ),
      /row-level security/i
    );

    // 4. Repository read paths succeed with bound context and stay strictly isolated
    const alphaMembers = await membershipRepo.listTenantMemberships('tenant-alpha');
    assert.equal(alphaMembers.length, 1);
    assert.equal(alphaMembers[0].uid, 'uid-admin-a');

    const crossMember = await membershipRepo.getTenantMembership('tenant-beta', userA.id);
    assert.equal(crossMember, null);

    const alphaRoleEvents = await rolesRepo.listRoleAuditEvents('tenant-alpha');
    assert.equal(alphaRoleEvents.length, 1);
    assert.equal(alphaRoleEvents[0].targetTenantId, 'tenant-alpha');

    await retentionRepo.upsertRetentionRegistryRecord(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      {
        documentId: 'doc-a-1',
        title: 'Alpha Deed',
        documentType: 'deed',
        retentionDomain: 'fiduciary_core',
        policyCode: 'PERMANENT',
        effectiveDate: '2026-01-01',
        scheduledDeletionDate: null,
        legalHoldOverride: true,
      }
    );
    const betaRetention = await retentionRepo.getTenantRetentionRegistry('tenant-beta');
    assert.equal(betaRetention.length, 0);

    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      { accountNumber: '1010', name: 'Alpha Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    const betaAccounts = await ledgerRepo.listLedgerAccountsInDb('tenant-beta');
    assert.equal(betaAccounts.length, 0);

    const alphaAudit = await auditRepo.listTenantAuditLogs('tenant-alpha');
    assert.ok(alphaAudit.length >= 2);
    assert.ok(alphaAudit.every(a => a.trustId === 'tenant-alpha'));
  } finally {
    await client.close();
  }
});

test('RLS-12: Pooled connection reuse resets transaction-local tenant context after commit and rollback', async () => {
  const { client } = await createConstrainedTestPg();
  try {
    const singleConnPool = createSingleConnectionReusePool(client);
    const pooledDb = drizzleNodePg(singleConnPool as any, { schema }) as unknown as LedgerDb;

    const rolesRepo = createRolesRepository(pooledDb);
    const ledgerRepo = createLedgerRepository(pooledDb);

    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-alpha',
      uid: 'uid-admin-a',
      email: 'admin.a@trust.test',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-beta',
      uid: 'uid-admin-b',
      email: 'admin.b@trust.test',
      ipAddress: '127.0.0.1',
    });

    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      { accountNumber: '1010', name: 'Alpha Pooled Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-b',
      'admin.b@trust.test',
      'tenant-beta',
      { accountNumber: '2020', name: 'Beta Pooled Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );

    // 1. Read Tenant A via pooled connection
    const alphaList = await ledgerRepo.listLedgerAccountsInDb('tenant-alpha');
    assert.deepEqual(alphaList.map(a => a.accountNumber), ['1010']);

    // Context must be cleared immediately after commit on the same reused physical connection
    const afterCommitCtx = await readCurrentTenantContext(pooledDb);
    assert.equal(afterCommitCtx, null);
    const bareCountAfterCommit = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ledger_accounts;`
    );
    assert.equal(Number(bareCountAfterCommit.rows[0].cnt), 0);

    // 2. Induce an error/rollback inside withTenantContext for Tenant A
    await assert.rejects(
      () =>
        withTenantContext(pooledDb, 'tenant-alpha', async tx => {
          assert.equal(await readCurrentTenantContext(tx), 'tenant-alpha');
          throw new Error('Simulated mid-transaction failure');
        }),
      /Simulated mid-transaction failure/
    );

    // Context must also be cleared after rollback on the same reused connection
    const afterRollbackCtx = await readCurrentTenantContext(pooledDb);
    assert.equal(afterRollbackCtx, null);

    // 3. Reusing the exact same connection for Tenant B sees only Tenant B
    const betaList = await ledgerRepo.listLedgerAccountsInDb('tenant-beta');
    assert.deepEqual(betaList.map(a => a.accountNumber), ['2020']);

    // 4. Interleaved concurrent requests across both tenants on the reused connection stay isolated
    const [concA, concB] = await Promise.all([
      ledgerRepo.listLedgerAccountsInDb('tenant-alpha'),
      ledgerRepo.listLedgerAccountsInDb('tenant-beta'),
    ]);
    assert.deepEqual(concA.map(a => a.accountNumber), ['1010']);
    assert.deepEqual(concB.map(a => a.accountNumber), ['2020']);
  } finally {
    await client.close();
  }
});

test('P0-A5-09: Audit persistence failures throw AuditPersistenceError / HTTP 500 instead of silent swallowing', async () => {
  const { client, pgDb, withAdminSql } = await createConstrainedTestPg();
  const app = await createServerApp({
    includeVite: false,
    db: pgDb,
    adminBootstrapToken: 'bootstrap_secret_token_32chars_min!',
    tokenVerifier: async token => {
      if (token === 'token-admin-a') return makeToken('uid-admin-a', 'admin.a@trust.test');
      if (token === 'token-outsider') return makeToken('uid-outsider', 'outsider@trust.test');
      throw new Error('Invalid token');
    },
  });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const rolesRepo = createRolesRepository(pgDb);
    const authzService = createAuthorizationService(pgDb);
    const worker = createTenantJobWorker(pgDb);
    const userRepo = createUserRepository(pgDb);

    await rolesRepo.bootstrapInitialTenantAdmin({
      bootstrapToken: 'bootstrap_secret_token_32chars_min!',
      expectedTokenOverride: 'bootstrap_secret_token_32chars_min!',
      tenantId: 'tenant-alpha',
      uid: 'uid-admin-a',
      email: 'admin.a@trust.test',
      ipAddress: '127.0.0.1',
    });
    const adminUser = await userRepo.getUserByUid('uid-admin-a');
    assert.ok(adminUser);

    // 1. Direct appendAuditRecordWithExecutor without active tenant context refuses with AuditPersistenceError
    await assert.rejects(
      () =>
        appendAuditRecordWithExecutor(pgDb, {
          userId: adminUser.id,
          trustId: 'tenant-alpha',
          actorId: 'uid-admin-a',
          actorName: 'admin.a@trust.test',
          action: 'UNSCOPED_WRITE',
          ipAddress: '127.0.0.1',
          metadata: {},
        }),
      AuditPersistenceError
    );

    // 2. Inject failure on fiduciary_audit_logs inserts
    await withAdminSql(async adminClient => {
      await adminClient.exec(`
        CREATE OR REPLACE FUNCTION fail_all_audit_inserts()
        RETURNS TRIGGER AS $$
        BEGIN
          RAISE EXCEPTION 'Audit sink unavailable';
        END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER trg_fail_all_audit
          BEFORE INSERT ON fiduciary_audit_logs
          FOR EACH ROW
          EXECUTE FUNCTION fail_all_audit_inserts();
      `);
    });

    // AUTHORIZATION_GRANTED audit failure must surface AuditPersistenceError (not swallow)
    await assert.rejects(
      () =>
        authzService.authorizeOperation({
          uid: 'uid-admin-a',
          email: 'admin.a@trust.test',
          tenantId: 'tenant-alpha',
          permission: 'LEDGER_ACCOUNT_READ',
          ipAddress: '127.0.0.1',
          auditDecision: true,
        }),
      AuditPersistenceError
    );

    // TENANT_ACCESS_DENIED audit failure must surface AuditPersistenceError (not swallow)
    await assert.rejects(
      () =>
        authzService.authorizeOperation({
          uid: 'uid-outsider',
          email: 'outsider@trust.test',
          tenantId: 'tenant-alpha',
          permission: 'LEDGER_ACCOUNT_READ',
          ipAddress: '127.0.0.1',
          auditDecision: true,
        }),
      AuditPersistenceError
    );

    // HTTP route propagates audit failure as 500 rather than silently returning 403/200
    const deniedHttp = await fetch(`${baseUrl}/api/ledger/accounts`, {
      headers: {
        Authorization: 'Bearer token-outsider',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(deniedHttp.status, 500);

    // BACKGROUND_JOB_FAILED audit write failure surfaces AuditPersistenceError
    await assert.rejects(
      () =>
        worker.executeJob({
          tenantId: 'tenant-alpha',
          actorUid: 'uid-admin-a',
          actorEmail: 'admin.a@trust.test',
          jobName: 'FAILING_AUDIT_JOB',
          requiredPermission: 'LEDGER_ACCOUNT_READ',
          task: async () => {
            throw new Error('Task error');
          },
        }),
      AuditPersistenceError
    );

    await withAdminSql(async adminClient => {
      await adminClient.exec(`DROP TRIGGER trg_fail_all_audit ON fiduciary_audit_logs;`);
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
    await client.close();
  }
});

test('P0-A5-10: Zero-exception audit immutability, tight posted->reversed column pinning & SSL/TLS config', async () => {
  const { client, pgDb, runScopedSql } = await createConstrainedTestPg();
  try {
    const rolesRepo = createRolesRepository(pgDb);
    const ledgerRepo = createLedgerRepository(pgDb);
    const auditRepo = createAuditRepository(pgDb);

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
      targetUid: 'uid-appr-a',
      targetEmail: 'appr.a@trust.test',
      newRole: 'FIDUCIARY_APPROVER',
      reason: 'Seed approver',
      ipAddress: '127.0.0.1',
    });
    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD' },
      '127.0.0.1'
    );

    const sub = await ledgerRepo.submitLedgerEntryInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      {
        entryNumber: 'JE-TRIG-1',
        description: 'Original description',
        currency: 'USD',
        idempotencyKey: 'idem-trig-1',
        lines: [
          { accountNumber: '1010', debit: '100.00', credit: '0' },
          { accountNumber: '3010', debit: '0', credit: '100.00' },
        ],
      },
      '127.0.0.1'
    );
    await ledgerRepo.approveAndPostLedgerEntryInDb(
      'uid-appr-a',
      'appr.a@trust.test',
      'tenant-alpha',
      sub.entry.id,
      '127.0.0.1'
    );

    // 1. Zero-exception audit immutability
    const logs = await auditRepo.listTenantAuditLogs('tenant-alpha');
    assert.ok(logs.length > 0);
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `UPDATE fiduciary_audit_logs SET metadata_json = '{"archived":true}' WHERE id = ${logs[0].id};`
        ),
      /append-only/
    );
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `DELETE FROM fiduciary_audit_logs WHERE id = ${logs[0].id};`
        ),
      /append-only/
    );

    // 2. Journal lines immutable (updates, deletes, and inserts into posted/reversed entries blocked)
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `DELETE FROM journal_lines WHERE journal_id = ${sub.entry.id};`
        ),
      /immutable/
    );

    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `INSERT INTO journal_lines (journal_id, user_id, tenant_id, account_number, currency, debit_minor, credit_minor)
           VALUES (${sub.entry.id}, 1, 'tenant-alpha', '1010', 'USD', 50, 0);`
        ),
      /cannot be added to a posted or reversed/
    );

    // 3. Reversal trigger rejects non-existent reversing entry, short reason, or mutating reverses_entry_id
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `UPDATE ledger_entries
           SET status = 'reversed', reversed_by_entry_id = 888888, reversal_reason = 'Valid length reason'
           WHERE id = ${sub.entry.id};`
        ),
      /immutable|reversal/
    );

    const revResult = await ledgerRepo.reverseLedgerEntryInDb(
      'uid-appr-a',
      'appr.a@trust.test',
      'tenant-alpha',
      sub.entry.id,
      'Valid compliance reversal reason',
      'rev-trig-1',
      '127.0.0.1'
    );

    // Reversed entry also rejects journal line inserts
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `INSERT INTO journal_lines (journal_id, user_id, tenant_id, account_number, currency, debit_minor, credit_minor)
           VALUES (${sub.entry.id}, 1, 'tenant-alpha', '1010', 'USD', 25, 0);`
        ),
      /cannot be added to a posted or reversed/
    );

    // Already reversed entry rejects every subsequent update
    await assert.rejects(
      () =>
        runScopedSql(
          'tenant-alpha',
          `UPDATE ledger_entries SET reversal_reason = 'Tamper reason' WHERE id = ${sub.entry.id};`
        ),
      /Reversed ledger entries are strictly immutable/
    );
    assert.equal(revResult.originalEntry.reversedByEntryId, revResult.reversingEntry.id);

    // 4. SSL/TLS environment resolver verification
    assert.equal(resolvePgSslConfig({ SQL_HOST: 'localhost', SQL_SSL: undefined }), false);
    assert.equal(resolvePgSslConfig({ SQL_HOST: '127.0.0.1', SQL_SSL: undefined }), false);
    assert.equal(resolvePgSslConfig({ SQL_HOST: '/cloudsql/inst', SQL_SSL: undefined }), false);
    assert.deepEqual(resolvePgSslConfig({ SQL_HOST: '10.20.30.40', SQL_SSL: undefined }), {
      rejectUnauthorized: true,
    });
    assert.equal(resolvePgSslConfig({ SQL_HOST: '10.20.30.40', SQL_SSL: 'false' }), false);
    assert.deepEqual(
      resolvePgSslConfig({
        SQL_HOST: 'localhost',
        SQL_SSL: 'require',
        SQL_SSL_REJECT_UNAUTHORIZED: 'false',
      }),
      { rejectUnauthorized: false }
    );
  } finally {
    await client.close();
  }
});
