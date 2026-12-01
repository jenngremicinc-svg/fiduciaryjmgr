/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 Phase A Remediation Test Suite (P0-01 through P0-05)
 * Uses embedded PostgreSQL (PGlite + Drizzle ORM) and real Express HTTP routes
 * to verify unified financial execution, server-controlled RBAC/bootstrap,
 * strict tenant isolation, fixed-point precision & concurrent idempotency,
 * and append-only SHA-256 audit chain integrity + tamper detection.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { DecodedIdToken } from 'firebase-admin/auth';
import * as schema from '../src/db/schema.ts';
import { MAX_SAFE_MONETARY_AMOUNT, toMinorUnits } from '../src/db/schema.ts';
import { createUserRepository } from '../src/db/users.ts';
import { createRolesRepository } from '../src/db/rolesRepository.ts';
import { createAuditRepository } from '../src/db/auditRepository.ts';
import {
  createLedgerRepository,
  LedgerNotFoundError,
  type LedgerDb,
} from '../src/db/ledgerRepository.ts';
import { LedgerService, LedgerStateError } from '../src/services/ledgerService.ts';
import { createServerApp } from '../server.ts';

async function createTestPgEnvironment() {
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
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE UNIQUE INDEX uk_ledger_tenant_account ON ledger_accounts(tenant_id, account_number);

    CREATE TABLE retention_registry (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      document_id TEXT NOT NULL,
      title TEXT NOT NULL,
      document_type TEXT NOT NULL,
      retention_domain TEXT NOT NULL,
      policy_code TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      scheduled_deletion_date TEXT,
      legal_hold_override BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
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
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE UNIQUE INDEX uk_ledger_tenant_idempotency ON ledger_entries(tenant_id, idempotency_key);

    CREATE TABLE journal_lines (
      id SERIAL PRIMARY KEY,
      journal_id INTEGER NOT NULL REFERENCES ledger_entries(id) ON DELETE RESTRICT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      tenant_id TEXT NOT NULL,
      account_number TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      debit_minor BIGINT NOT NULL DEFAULT 0,
      credit_minor BIGINT NOT NULL DEFAULT 0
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
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE UNIQUE INDEX uk_audit_trust_seq ON fiduciary_audit_logs(trust_id, sequence_number);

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
  `);

  const pgDb = drizzle(client, { schema }) as unknown as LedgerDb;
  return { client, pgDb };
}

function makeToken(uid: string, email: string, extraClaims: Record<string, unknown> = {}): DecodedIdToken {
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
    ...extraClaims,
  };
}

async function withPgTestServer(
  run: (ctx: { baseUrl: string; client: PGlite; pgDb: LedgerDb }) => Promise<void>,
  options: { adminBootstrapToken?: string } = {}
) {
  const { client, pgDb } = await createTestPgEnvironment();

  const tokenMap = new Map<string, DecodedIdToken>([
    ['token-jenn', makeToken('uid-jenn', 'jenngremicinc@gmail.com')],
    ['token-admin-alpha', makeToken('uid-admin-a', 'admin.a@trust.test')],
    ['token-op-alpha', makeToken('uid-op-a', 'op.a@trust.test')],
    ['token-appr-alpha', makeToken('uid-appr-a', 'appr.a@trust.test')],
    ['token-ro-alpha', makeToken('uid-ro-a', 'ro.a@trust.test')],
    ['token-admin-beta', makeToken('uid-admin-b', 'admin.b@trust.test')],
    ['token-op-beta', makeToken('uid-op-b', 'op.b@trust.test')],
    ['token-claimed-super', makeToken('uid-super', 'super@trust.test', { admin: true })],
  ]);

  const app = await createServerApp({
    includeVite: false,
    db: pgDb,
    adminBootstrapToken: options.adminBootstrapToken ?? 'bootstrap_secret_token_32chars_min!',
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

test('P0-01: Legacy in-memory LedgerService fails closed in production server runtime', async () => {
  const prevSqlHost = process.env.SQL_HOST;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.SQL_HOST = '10.0.0.1';
    process.env.NODE_ENV = 'production';

    await assert.rejects(
      () =>
        LedgerService.submitJournalEntry(
          {
            tenantId: 'tenant-prod',
            entryNumber: 'JE-1',
            description: 'Attempted bypass',
            currency: 'USD',
            actorId: 'usr-1',
            idempotencyKey: 'key-1',
            lines: [
              { accountId: '1010', debit: 100, credit: 0 },
              { accountId: '3010', debit: 0, credit: 100 },
            ],
          },
          { userId: 'usr-1', tenantId: 'tenant-prod', roles: ['FIDUCIARY_OPERATOR'] }
        ),
      LedgerStateError
    );

    assert.throws(
      () =>
        LedgerService.postJournalEntry({
          tenantId: 'tenant-prod',
          entryNumber: 'JE-2',
          description: 'Attempted sync bypass',
          currency: 'USD',
          actorId: 'usr-1',
          idempotencyKey: 'key-2',
          lines: [
            { accountId: '1010', debit: 100, credit: 0 },
            { accountId: '3010', debit: 0, credit: 100 },
          ],
        }),
      LedgerStateError
    );

    assert.throws(
      () => LedgerService.getJournalEntry('je-1', 'tenant-prod'),
      LedgerStateError
    );
    assert.throws(
      () => LedgerService.listJournalEntries('tenant-prod'),
      LedgerStateError
    );
  } finally {
    if (prevSqlHost === undefined) delete process.env.SQL_HOST;
    else process.env.SQL_HOST = prevSqlHost;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});

test('P0-02: Zero hardcoded admin email, server-controlled one-time bootstrap, role audit & revocation', async () => {
  await withPgTestServer(async ({ baseUrl }) => {
    // 1. Even previously hardcoded email syncs as least-privilege AUDITOR_READONLY
    const meRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: 'Bearer token-jenn' },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { user: { role: string } };
    assert.equal(meJson.user.role, 'AUDITOR_READONLY');

    // Without tenant membership, financial routes reject with 403
    const deniedRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-jenn',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(deniedRes.status, 403);

    // 2. Wrong bootstrap token rejected with 403
    const badBoot = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ bootstrapToken: 'wrong-token-value' }),
    });
    assert.equal(badBoot.status, 403);

    // 3. Valid bootstrap succeeds once (201) and locks out subsequent attempts (409)
    const okBoot = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
    });
    assert.equal(okBoot.status, 201);

    const secondBoot = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
    });
    assert.equal(secondBoot.status, 409);

    // 4. Tenant admin assigns FIDUCIARY_OPERATOR and FIDUCIARY_APPROVER roles
    const grantOp = await fetch(`${baseUrl}/api/auth/roles`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-op-a',
        targetEmail: 'op.a@trust.test',
        role: 'FIDUCIARY_OPERATOR',
        reason: 'Assign trust accounting preparer',
      }),
    });
    assert.equal(grantOp.status, 200);

    // Non-admin operator cannot manage roles (403)
    const nonAdminGrant = await fetch(`${baseUrl}/api/auth/roles`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-ro-a',
        targetEmail: 'ro.a@trust.test',
        role: 'FIDUCIARY_ADMIN',
        reason: 'Privilege escalation attempt',
      }),
    });
    assert.equal(nonAdminGrant.status, 403);

    // Role audit log records bootstrap + grant
    const roleAuditRes = await fetch(`${baseUrl}/api/auth/roles/audit`, {
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(roleAuditRes.status, 200);
    const roleAuditJson = (await roleAuditRes.json()) as {
      events: Array<{ newRole: string; reason: string }>;
    };
    assert.equal(roleAuditJson.events.length, 2);

    // Revoking operator immediately blocks access (403)
    const revokeOp = await fetch(`${baseUrl}/api/auth/roles`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-op-a',
        targetEmail: 'op.a@trust.test',
        role: 'FIDUCIARY_OPERATOR',
        status: 'REVOKED',
        reason: 'Offboarding fiduciary preparer',
      }),
    });
    assert.equal(revokeOp.status, 200);

    const postRevokeAccess = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(postRevokeAccess.status, 403);
  });
});

test('P0-03: Strict tenant isolation rejects cross-tenant reads, mutations, approvals, and audit access', async () => {
  await withPgTestServer(async ({ baseUrl, pgDb }) => {
    const rolesRepo = createRolesRepository(pgDb);
    const ledgerRepo = createLedgerRepository(pgDb);

    // Bootstrap & seed tenant-alpha and tenant-beta separately
    for (const [tenant, adminToken, opToken, opUid, opEmail, apprUid, apprEmail] of [
      ['tenant-alpha', 'token-admin-alpha', 'token-op-alpha', 'uid-op-a', 'op.a@trust.test', 'uid-appr-a', 'appr.a@trust.test'],
      ['tenant-beta', 'token-admin-beta', 'token-op-beta', 'uid-op-b', 'op.b@trust.test', 'uid-appr-b', 'appr.b@trust.test'],
    ] as const) {
      const boot = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          'x-tenant-id': tenant,
        },
        body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
      });
      assert.equal(boot.status, 201);

      await rolesRepo.grantOrUpdateTenantRole({
        actorUid: tenant === 'tenant-alpha' ? 'uid-admin-a' : 'uid-admin-b',
        actorEmail: tenant === 'tenant-alpha' ? 'admin.a@trust.test' : 'admin.b@trust.test',
        tenantId: tenant,
        targetUid: opUid,
        targetEmail: opEmail,
        newRole: 'FIDUCIARY_OPERATOR',
        reason: 'Seed tenant operator',
        ipAddress: '127.0.0.1',
      });
      await rolesRepo.grantOrUpdateTenantRole({
        actorUid: tenant === 'tenant-alpha' ? 'uid-admin-a' : 'uid-admin-b',
        actorEmail: tenant === 'tenant-alpha' ? 'admin.a@trust.test' : 'admin.b@trust.test',
        tenantId: tenant,
        targetUid: apprUid,
        targetEmail: apprEmail,
        newRole: 'FIDUCIARY_APPROVER',
        reason: 'Seed tenant approver',
        ipAddress: '127.0.0.1',
      });

      await ledgerRepo.createLedgerAccountInDb(
        opUid,
        opEmail,
        tenant,
        { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD', status: 'active' },
        '127.0.0.1'
      );
      await ledgerRepo.createLedgerAccountInDb(
        opUid,
        opEmail,
        tenant,
        { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD', status: 'active' },
        '127.0.0.1'
      );
      void opToken;
    }

    // Operator A submits & Approver A approves an entry in tenant-alpha
    const submitAlpha = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        entryNumber: 'JE-ALPHA-1',
        description: 'Alpha trust deposit',
        currency: 'USD',
        idempotencyKey: 'shared-idem-key-1',
        lines: [
          { accountNumber: '1010', debit: 500, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 500 },
        ],
      }),
    });
    assert.equal(submitAlpha.status, 201);
    const { entry: alphaEntry } = (await submitAlpha.json()) as { entry: { id: number } };

    // Cross-tenant attacks: Operator B & Admin B try accessing tenant-alpha
    const crossReads = [
      ['GET', '/api/ledger/accounts'],
      ['GET', '/api/ledger/entries'],
      ['GET', `/api/ledger/entries/${alphaEntry.id}`],
      ['GET', '/api/audit/logs'],
      ['GET', '/api/audit/verify'],
      ['GET', '/api/retention-registry'],
    ] as const;

    for (const [method, endpoint] of crossReads) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: {
          Authorization: 'Bearer token-admin-beta',
          'x-tenant-id': 'tenant-alpha',
        },
      });
      assert.equal(res.status, 403, `Cross-tenant ${method} ${endpoint} must return 403`);
    }

    const crossApprove = await fetch(`${baseUrl}/api/ledger/entries/${alphaEntry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-beta',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(crossApprove.status, 403);

    // Conflicting header vs body tenantId returns 400
    const conflictHeader = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        tenantId: 'tenant-beta',
        entryNumber: 'JE-CONFLICT',
        description: 'Tenant mismatch',
        currency: 'USD',
        idempotencyKey: 'mismatch-1',
        lines: [
          { accountNumber: '1010', debit: 10, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 10 },
        ],
      }),
    });
    assert.equal(conflictHeader.status, 400);

    // Same idempotency key in tenant-beta succeeds independently (composite tenant+key uniqueness)
    const submitBeta = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-beta',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-beta',
      },
      body: JSON.stringify({
        entryNumber: 'JE-BETA-1',
        description: 'Beta trust deposit',
        currency: 'USD',
        idempotencyKey: 'shared-idem-key-1',
        lines: [
          { accountNumber: '1010', debit: 750, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 750 },
        ],
      }),
    });
    assert.equal(submitBeta.status, 201);

    // Direct repository isolation check: tenant-beta query cannot retrieve tenant-alpha's entry ID
    await assert.rejects(
      () => ledgerRepo.getLedgerEntryWithLinesInDb('tenant-beta', alphaEntry.id),
      LedgerNotFoundError
    );
    const betaEntries = await ledgerRepo.listTenantLedgerEntries('tenant-beta');
    assert.equal(betaEntries.every(e => e.tenantId === 'tenant-beta'), true);
    assert.equal(betaEntries.some(e => e.id === alphaEntry.id), false);
  });
});

test('P0-04: Precision bounds, frozen account guard, concurrent idempotency & conflict detection', async () => {
  await withPgTestServer(async ({ baseUrl, pgDb }) => {
    const rolesRepo = createRolesRepository(pgDb);

    await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
    });
    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin-a',
      actorEmail: 'admin.a@trust.test',
      tenantId: 'tenant-alpha',
      targetUid: 'uid-op-a',
      targetEmail: 'op.a@trust.test',
      newRole: 'FIDUCIARY_OPERATOR',
      reason: 'Operator setup',
      ipAddress: '127.0.0.1',
    });

    // Precision policy unit boundary checks
    assert.equal(toMinorUnits(123.4567), 1234567);
    assert.throws(() => toMinorUnits(10.00005), /4-decimal-place precision policy/);
    assert.throws(() => toMinorUnits(MAX_SAFE_MONETARY_AMOUNT + 1), /safe precision boundary/);

    // Create active & frozen ledger accounts
    const activeAcct = await fetch(`${baseUrl}/api/ledger/accounts`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        accountNumber: '1010',
        name: 'Trust Cash',
        type: 'asset',
        status: 'active',
      }),
    });
    assert.equal(activeAcct.status, 201);

    const creditAcct = await fetch(`${baseUrl}/api/ledger/accounts`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        accountNumber: '3010',
        name: 'Trust Principal',
        type: 'equity',
        status: 'active',
      }),
    });
    assert.equal(creditAcct.status, 201);

    const frozenAcct = await fetch(`${baseUrl}/api/ledger/accounts`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        accountNumber: '9999',
        name: 'Frozen Suspense Account',
        type: 'liability',
        status: 'frozen',
      }),
    });
    assert.equal(frozenAcct.status, 201);

    // Reject >4 decimal precision in HTTP submission
    const subDecimal = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        entryNumber: 'JE-PREC-ERR',
        description: 'Sub-mill precision',
        currency: 'USD',
        idempotencyKey: 'idem-prec-1',
        lines: [
          { accountNumber: '1010', debit: 10.00005, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 10.00005 },
        ],
      }),
    });
    assert.equal(subDecimal.status, 400);

    // Reject posting against frozen account
    const frozenSubmit = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        entryNumber: 'JE-FROZEN',
        description: 'Attempt to post to frozen account',
        currency: 'USD',
        idempotencyKey: 'idem-frozen-1',
        lines: [
          { accountNumber: '1010', debit: 100, credit: 0 },
          { accountNumber: '9999', debit: 0, credit: 100 },
        ],
      }),
    });
    assert.equal(frozenSubmit.status, 400);

    // Concurrent idempotent submission collision test: 5 simultaneous identical requests
    const payload = {
      entryNumber: 'JE-CONC-1',
      description: 'Concurrent fiduciary distribution',
      currency: 'USD',
      idempotencyKey: 'idem-concurrent-key',
      lines: [
        { accountNumber: '1010', debit: 1250.25, credit: 0 },
        { accountNumber: '3010', debit: 0, credit: 1250.25 },
      ],
    };

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/ledger/entries`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-op-alpha',
            'Content-Type': 'application/json',
            'x-tenant-id': 'tenant-alpha',
          },
          body: JSON.stringify(payload),
        }).then(async r => ({ status: r.status, body: (await r.json()) as { entry: { id: number } } }))
      )
    );

    const createdCount = responses.filter(r => r.status === 201).length;
    const replayCount = responses.filter(r => r.status === 200).length;
    assert.equal(createdCount, 1, 'Exactly one concurrent submission should create the entry');
    assert.equal(replayCount, 4, 'Other 4 concurrent duplicates should cleanly replay');

    const distinctEntryIds = new Set(responses.map(r => r.body.entry.id));
    assert.equal(distinctEntryIds.size, 1);

    // Payload mismatch with same idempotencyKey returns 409 Conflict
    const conflictRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        ...payload,
        lines: [
          { accountNumber: '1010', debit: 9999, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 9999 },
        ],
      }),
    });
    assert.equal(conflictRes.status, 409);
  });
});

test('P0-05: Append-only audit chain preserves concurrent sequence order, blocks DB mutation, and detects tampering', async () => {
  const { client, pgDb } = await createTestPgEnvironment();
  try {
    const userRepo = createUserRepository(pgDb);
    const auditRepo = createAuditRepository(pgDb);
    const owner = await userRepo.getOrCreateUser('uid-audit-actor', 'audit@trust.test');

    // 1. Concurrent appends serialize strictly via pg_advisory_xact_lock + uk_audit_trust_seq
    await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        auditRepo.appendTenantAuditLog({
          userId: owner.id,
          trustId: 'trust-chain-1',
          actorId: owner.uid,
          actorName: owner.email,
          action: `CONCURRENT_EVENT_${idx + 1}`,
          ipAddress: '127.0.0.1',
          metadata: { index: idx + 1 },
        })
      )
    );

    const logs = await auditRepo.listTenantAuditLogs('trust-chain-1');
    assert.equal(logs.length, 8);
    assert.deepEqual(
      logs.map(l => l.sequenceNumber),
      [1, 2, 3, 4, 5, 6, 7, 8]
    );

    const validCheck = await auditRepo.verifyTenantAuditChain('trust-chain-1');
    assert.equal(validCheck.isValid, true);
    assert.equal(validCheck.checkedCount, 8);

    // 2. Database trigger prohibits UPDATE and DELETE on fiduciary_audit_logs
    await assert.rejects(
      () => client.exec(`UPDATE fiduciary_audit_logs SET action = 'TAMPERED' WHERE sequence_number = 2;`),
      /append-only/
    );
    await assert.rejects(
      () => client.exec(`DELETE FROM fiduciary_audit_logs WHERE sequence_number = 2;`),
      /append-only/
    );

    // 3. Deliberate payload alteration simulation detects hash corruption at sequence 3
    await client.exec(`ALTER TABLE fiduciary_audit_logs DISABLE TRIGGER trg_fiduciary_audit_logs_immutable;`);
    await client.exec(`UPDATE fiduciary_audit_logs SET metadata_json = '{"tampered":true}' WHERE sequence_number = 3;`);

    const tamperResult = await auditRepo.verifyTenantAuditChain('trust-chain-1');
    assert.equal(tamperResult.isValid, false);
    assert.equal(tamperResult.brokenAtSequence, 3);

    // 4. Deliberate row deletion detects sequence/chain break
    await client.exec(`DELETE FROM fiduciary_audit_logs WHERE sequence_number = 2;`);
    const deletionResult = await auditRepo.verifyTenantAuditChain('trust-chain-1');
    assert.equal(deletionResult.isValid, false);
    assert.equal(deletionResult.brokenAtSequence, 2);
  } finally {
    await client.close();
  }
});

test('P0-A2: Role capability matrix, reversal preservation, atomic transaction rollback, and durable rejection audit survival', async () => {
  await withPgTestServer(async ({ baseUrl, client, pgDb }) => {
    const rolesRepo = createRolesRepository(pgDb);
    const auditRepo = createAuditRepository(pgDb);

    await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
    });

    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin-a',
      actorEmail: 'admin.a@trust.test',
      tenantId: 'tenant-alpha',
      targetUid: 'uid-op-a',
      targetEmail: 'op.a@trust.test',
      newRole: 'FIDUCIARY_OPERATOR',
      reason: 'Operator setup',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin-a',
      actorEmail: 'admin.a@trust.test',
      tenantId: 'tenant-alpha',
      targetUid: 'uid-appr-a',
      targetEmail: 'appr.a@trust.test',
      newRole: 'FIDUCIARY_APPROVER',
      reason: 'Approver setup',
      ipAddress: '127.0.0.1',
    });
    await rolesRepo.grantOrUpdateTenantRole({
      actorUid: 'uid-admin-a',
      actorEmail: 'admin.a@trust.test',
      tenantId: 'tenant-alpha',
      targetUid: 'uid-ro-a',
      targetEmail: 'ro.a@trust.test',
      newRole: 'AUDITOR_READONLY',
      reason: 'Readonly auditor setup',
      ipAddress: '127.0.0.1',
    });

    const ledgerRepo = createLedgerRepository(pgDb);
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op-a',
      'op.a@trust.test',
      'tenant-alpha',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD', status: 'active' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-op-a',
      'op.a@trust.test',
      'tenant-alpha',
      { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD', status: 'active' },
      '127.0.0.1'
    );

    const entryPayload = {
      entryNumber: 'JE-LIFE-100',
      description: 'Trust principal distribution',
      currency: 'USD',
      idempotencyKey: 'idem-life-100',
      lines: [
        { accountNumber: '1010', debit: 3250.75, credit: 0 },
        { accountNumber: '3010', debit: 0, credit: 3250.75 },
      ],
    };

    // 1. AUDITOR_READONLY and FIDUCIARY_APPROVER cannot submit (403)
    for (const deniedSubmitToken of ['token-ro-alpha', 'token-appr-alpha']) {
      const res = await fetch(`${baseUrl}/api/ledger/entries`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${deniedSubmitToken}`,
          'Content-Type': 'application/json',
          'x-tenant-id': 'tenant-alpha',
        },
        body: JSON.stringify(entryPayload),
      });
      assert.equal(res.status, 403);
    }

    // 2. Unbalanced journal rejected (400)
    const unbalancedRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        ...entryPayload,
        entryNumber: 'JE-UNBAL-1',
        idempotencyKey: 'idem-unbal-1',
        lines: [
          { accountNumber: '1010', debit: 100, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 99 },
        ],
      }),
    });
    assert.equal(unbalancedRes.status, 400);

    // 3. Operator submits balanced entry (201), cannot approve or reverse (403)
    const submitRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify(entryPayload),
    });
    assert.equal(submitRes.status, 201);
    const { entry: pendingEntry } = (await submitRes.json()) as { entry: { id: number } };

    for (const deniedApproveToken of ['token-op-alpha', 'token-ro-alpha']) {
      const denyApprove = await fetch(`${baseUrl}/api/ledger/entries/${pendingEntry.id}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${deniedApproveToken}`,
          'x-tenant-id': 'tenant-alpha',
        },
      });
      assert.equal(denyApprove.status, 403);
    }

    // 4. Approver posts & reverses entry, preserving original row & lines
    const approveRes = await fetch(`${baseUrl}/api/ledger/entries/${pendingEntry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(approveRes.status, 200);

    const reverseRes = await fetch(`${baseUrl}/api/ledger/entries/${pendingEntry.id}/reverse`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ reason: 'Correcting misclassified trust distribution' }),
    });
    assert.equal(reverseRes.status, 200);
    const reversalBody = (await reverseRes.json()) as {
      originalEntry: { id: number; status: string; reversedByEntryId: number };
      reversingEntry: { id: number; status: string; entryNumber: string };
    };
    assert.equal(reversalBody.originalEntry.status, 'reversed');
    assert.equal(reversalBody.originalEntry.reversedByEntryId, reversalBody.reversingEntry.id);
    assert.equal(reversalBody.reversingEntry.status, 'posted');
    assert.equal(reversalBody.reversingEntry.entryNumber, 'JE-LIFE-100-REV');

    const origDetail = await fetch(`${baseUrl}/api/ledger/entries/${pendingEntry.id}`, {
      headers: { Authorization: 'Bearer token-ro-alpha', 'x-tenant-id': 'tenant-alpha' },
    }).then(r => r.json() as Promise<{ lines: Array<{ accountNumber: string; debit: number; credit: number }> }>);
    const revDetail = await fetch(`${baseUrl}/api/ledger/entries/${reversalBody.reversingEntry.id}`, {
      headers: { Authorization: 'Bearer token-ro-alpha', 'x-tenant-id': 'tenant-alpha' },
    }).then(r => r.json() as Promise<{ lines: Array<{ accountNumber: string; debit: number; credit: number }> }>);

    assert.equal(origDetail.lines[0].debit, 3250.75);
    assert.equal(origDetail.lines[1].credit, 3250.75);
    assert.equal(revDetail.lines[0].credit, 3250.75);
    assert.equal(revDetail.lines[1].debit, 3250.75);

    // Double-reversal rejected with 409
    const doubleRev = await fetch(`${baseUrl}/api/ledger/entries/${pendingEntry.id}/reverse`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ reason: 'Duplicate reversal attempt' }),
    });
    assert.equal(doubleRev.status, 409);

    // 5. Mid-transaction DB failure rolls back ledger_entries AND journal_lines completely
    await client.exec(`
      CREATE OR REPLACE FUNCTION fail_journal_lines_insert()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'Simulated mid-transaction journal_lines failure';
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER trg_fail_journal_lines
        BEFORE INSERT ON journal_lines
        FOR EACH ROW
        EXECUTE FUNCTION fail_journal_lines_insert();
    `);

    const failedTxRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        entryNumber: 'JE-ROLLBACK-1',
        description: 'Must roll back completely on line insert error',
        currency: 'USD',
        idempotencyKey: 'idem-rollback-1',
        lines: [
          { accountNumber: '1010', debit: 900, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 900 },
        ],
      }),
    });
    assert.equal(failedTxRes.status, 500);

    await client.exec(`DROP TRIGGER trg_fail_journal_lines ON journal_lines;`);

    const rolledBackCount = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ledger_entries WHERE entry_number = 'JE-ROLLBACK-1';`
    );
    assert.equal(Number(rolledBackCount.rows[0].cnt), 0, 'Rolled-back header must not persist');

    // 6. Durable rejection & failure audit evidence survived rolled-back transactions & unbroken chain
    const auditLogs = await auditRepo.listTenantAuditLogs('tenant-alpha');
    const actions = auditLogs.map(l => l.action);
    assert.ok(actions.includes('TENANT_ACCESS_DENIED'));
    assert.ok(actions.includes('LEDGER_ENTRY_REJECTED'));
    assert.ok(actions.includes('LEDGER_REVERSAL_REJECTED'));

    const rollbackAudit = auditLogs.find(
      l => l.action === 'LEDGER_ENTRY_REJECTED' && l.metadataJson.includes('JE-ROLLBACK-1')
    );
    assert.ok(rollbackAudit, 'Failed transaction audit record must survive ledger rollback');

    const chainVerification = await auditRepo.verifyTenantAuditChain('tenant-alpha');
    assert.equal(chainVerification.isValid, true);
  });
});

test('P0-A2 Auth Controls: blocks claim-based privilege elevation, enforces SoD self-approval block, account suspension, and tenant removal', async () => {
  await withPgTestServer(async ({ baseUrl, pgDb }) => {
    const auditRepo = createAuditRepository(pgDb);

    // Bootstrap tenant-alpha admin
    const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({ bootstrapToken: 'bootstrap_secret_token_32chars_min!' }),
    });
    assert.equal(bootRes.status, 201);

    // 1. User with Firebase custom claim { admin: true } CANNOT bypass tenant_memberships (AUTH-04/05/07)
    const claimBypassRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-claimed-super',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(claimBypassRes.status, 403);

    const ledgerRepo = createLedgerRepository(pgDb);
    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      { accountNumber: '1010', name: 'Trust Cash', type: 'asset', currency: 'USD', status: 'active' },
      '127.0.0.1'
    );
    await ledgerRepo.createLedgerAccountInDb(
      'uid-admin-a',
      'admin.a@trust.test',
      'tenant-alpha',
      { accountNumber: '3010', name: 'Trust Principal', type: 'equity', currency: 'USD', status: 'active' },
      '127.0.0.1'
    );

    // 2. Self-approval blocked by Separation of Duties even for FIDUCIARY_ADMIN (AUTH-09)
    const adminSubmitRes = await fetch(`${baseUrl}/api/ledger/entries`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        entryNumber: 'JE-SOD-1',
        description: 'Admin submitted entry requiring independent approver',
        currency: 'USD',
        idempotencyKey: 'idem-sod-1',
        lines: [
          { accountNumber: '1010', debit: 400, credit: 0 },
          { accountNumber: '3010', debit: 0, credit: 400 },
        ],
      }),
    });
    assert.equal(adminSubmitRes.status, 201);
    const { entry: adminEntry } = (await adminSubmitRes.json()) as { entry: { id: number } };

    const selfApproveRes = await fetch(`${baseUrl}/api/ledger/entries/${adminEntry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(selfApproveRes.status, 403);

    // Independent approver CAN approve admin's entry
    await fetch(`${baseUrl}/api/auth/roles`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-appr-a',
        targetEmail: 'appr.a@trust.test',
        role: 'FIDUCIARY_APPROVER',
        reason: 'Grant independent approver for SoD',
      }),
    });

    const indepApproveRes = await fetch(`${baseUrl}/api/ledger/entries/${adminEntry.id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-appr-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(indepApproveRes.status, 200);

    // 3. Account suspension immediately blocks user across /api/me and tenant routes (AUTH-12)
    await fetch(`${baseUrl}/api/auth/roles`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-op-a',
        targetEmail: 'op.a@trust.test',
        role: 'FIDUCIARY_OPERATOR',
        reason: 'Activate operator before suspension test',
      }),
    });

    const suspendRes = await fetch(`${baseUrl}/api/auth/users/status`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-op-a',
        status: 'SUSPENDED',
        reason: 'Temporary compliance hold on operator account',
      }),
    });
    assert.equal(suspendRes.status, 200);

    const suspendedMe = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: 'Bearer token-op-alpha' },
    });
    assert.equal(suspendedMe.status, 403);

    const suspendedLedger = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(suspendedLedger.status, 403);

    // 4. Tenant removal immediately blocks member even after user reactivation (AUTH-12)
    await fetch(`${baseUrl}/api/auth/users/status`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-op-a',
        status: 'ACTIVE',
        reason: 'Reactivate account before tenant removal test',
      }),
    });

    const removeMemberRes = await fetch(`${baseUrl}/api/auth/roles`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-admin-alpha',
        'Content-Type': 'application/json',
        'x-tenant-id': 'tenant-alpha',
      },
      body: JSON.stringify({
        targetUid: 'uid-op-a',
        targetEmail: 'op.a@trust.test',
        role: 'FIDUCIARY_OPERATOR',
        status: 'REMOVED',
        reason: 'Remove user from tenant membership',
      }),
    });
    assert.equal(removeMemberRes.status, 200);

    const removedAccess = await fetch(`${baseUrl}/api/ledger/entries`, {
      headers: {
        Authorization: 'Bearer token-op-alpha',
        'x-tenant-id': 'tenant-alpha',
      },
    });
    assert.equal(removedAccess.status, 403);

    // Verify durable authorization, SoD, suspension & removal audit chain integrity
    const logs = await auditRepo.listTenantAuditLogs('tenant-alpha');
    const actions = logs.map(l => l.action);
    assert.ok(actions.includes('SEPARATION_OF_DUTIES_VIOLATION'));
    assert.ok(actions.includes('USER_ACCOUNT_SUSPENDED'));
    assert.ok(actions.includes('TENANT_MEMBER_REMOVED'));
    assert.ok(actions.includes('TENANT_ACCESS_DENIED'));
    assert.ok(actions.includes('AUTHORIZATION_GRANTED'));

    const verification = await auditRepo.verifyTenantAuditChain('tenant-alpha');
    assert.equal(verification.isValid, true);
  });
});
