/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared PostgreSQL Test Harness (P0-A5-09 / P0-A5-10)
 * - Provisions blank PGlite databases strictly from authoritative `/drizzle/*.sql` migrations
 * - Verifies pg_class RLS/FORCE RLS flags, pg_policies, and immutability triggers
 * - Creates and enforces a constrained non-superuser runtime role (`NOSUPERUSER NOBYPASSRLS`)
 *   across all HTTP and repository suites (RLS-01, RLS-02, RLS-09, RLS-10, RLS-11)
 */

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import * as schema from '../../src/db/schema.ts';
import type { LedgerDb } from '../../src/db/ledgerRepository.ts';
import {
  applyAuthoritativeMigrations,
  assertConstrainedRuntimeRole,
  verifyCatalogRlsAndTriggers,
  type RolePrivilegeReport,
} from '../../src/db/migrationRunner.ts';

export const TEST_APP_ROLE = 'test_app_user';

export interface ConstrainedPgTestContext {
  client: PGlite;
  pgDb: LedgerDb;
  roleReport: RolePrivilegeReport;
  withAdminSql: <T>(fn: (client: PGlite) => Promise<T>) => Promise<T>;
  runScopedSql: <T = Record<string, unknown>>(
    tenantId: string,
    sqlText: string
  ) => Promise<{ rows: T[] }>;
}

export async function createConstrainedTestPg(): Promise<ConstrainedPgTestContext> {
  const client = new PGlite();

  await applyAuthoritativeMigrations(client);

  const pgDb = drizzle(client, { schema }) as unknown as LedgerDb;

  await verifyCatalogRlsAndTriggers(pgDb);

  await client.exec(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${TEST_APP_ROLE}') THEN
        CREATE ROLE ${TEST_APP_ROLE} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
      END IF;
    END $$;

    GRANT USAGE ON SCHEMA public TO ${TEST_APP_ROLE};
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${TEST_APP_ROLE};
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${TEST_APP_ROLE};
  `);

  await client.query(`SET ROLE ${TEST_APP_ROLE};`);
  const roleReport = await assertConstrainedRuntimeRole(pgDb);

  async function withAdminSql<T>(fn: (rawClient: PGlite) => Promise<T>): Promise<T> {
    await client.query('RESET ROLE;');
    try {
      return await fn(client);
    } finally {
      await client.query(`SET ROLE ${TEST_APP_ROLE};`);
      await assertConstrainedRuntimeRole(pgDb);
    }
  }

  async function runScopedSql<T = Record<string, unknown>>(
    tenantId: string,
    sqlText: string
  ): Promise<{ rows: T[] }> {
    await client.query('BEGIN');
    try {
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
      const result = await client.query<T>(sqlText);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  }

  return {
    client,
    pgDb,
    roleReport,
    withAdminSql,
    runScopedSql,
  };
}
