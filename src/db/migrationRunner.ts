/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Authoritative Migration Chain & PostgreSQL Security Catalog Verifier (P0-A5-09 / P0-A5-10)
 * Applies /drizzle/*.sql sequentially on blank or existing databases and verifies
 * constrained role privileges, FORCE ROW LEVEL SECURITY, and immutability triggers.
 */

import fs from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { extractRows, type TenantTx } from './tenantContext.ts';

export const REQUIRED_RLS_TABLES = [
  'ledger_accounts',
  'ledger_entries',
  'journal_lines',
  'fiduciary_audit_logs',
  'retention_registry',
  'tenant_memberships',
  'role_audit_events',
  'legal_holds',
  'accounting_periods',
] as const;

export const REQUIRED_IMMUTABILITY_TRIGGERS = [
  { tableName: 'fiduciary_audit_logs', triggerName: 'trg_fiduciary_audit_logs_immutable' },
  { tableName: 'journal_lines', triggerName: 'trg_journal_lines_immutable' },
  { tableName: 'ledger_entries', triggerName: 'trg_ledger_entries_immutable' },
] as const;

export interface RawSqlExecutor {
  exec: (query: string) => Promise<unknown>;
  query: <T = Record<string, unknown>>(query: string) => Promise<{ rows: T[] }>;
}

export function loadOrderedDrizzleMigrations(
  drizzleDir = path.resolve(process.cwd(), 'drizzle')
): Array<{ filename: string; sqlText: string }> {
  const files = fs
    .readdirSync(drizzleDir)
    .filter(name => /^\d+_.*\.sql$/i.test(name))
    .sort((a, b) => a.localeCompare(b));

  if (files.length === 0) {
    throw new Error(`No ordered SQL migration files found in ${drizzleDir}.`);
  }

  return files.map(filename => ({
    filename,
    sqlText: fs.readFileSync(path.join(drizzleDir, filename), 'utf8'),
  }));
}

export async function applyAuthoritativeMigrations(
  client: RawSqlExecutor,
  drizzleDir?: string
): Promise<string[]> {
  const migrations = loadOrderedDrizzleMigrations(drizzleDir);
  const applied: string[] = [];

  for (const migration of migrations) {
    await client.exec(migration.sqlText);
    applied.push(migration.filename);
  }

  return applied;
}

export interface RlsCatalogEntry {
  tableName: string;
  rlsEnabled: boolean;
  rlsForced: boolean;
  policyCount: number;
}

export async function verifyCatalogRlsAndTriggers(
  executor: Pick<TenantTx, 'execute'>
): Promise<{
  tables: RlsCatalogEntry[];
  triggers: Array<{ tableName: string; triggerName: string; enabled: boolean }>;
}> {
  const rlsResult = await executor.execute(sql`
    SELECT
      c.relname AS table_name,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced,
      COALESCE(p.policy_count, 0)::int AS policy_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN (
      SELECT schemaname, tablename, COUNT(*) AS policy_count
      FROM pg_policies
      GROUP BY schemaname, tablename
    ) p ON p.schemaname = n.nspname AND p.tablename = c.relname
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
    ORDER BY c.relname;
  `);

  const rows = extractRows<{
    table_name: string;
    rls_enabled: boolean;
    rls_forced: boolean;
    policy_count: number;
  }>(rlsResult);

  const byTable = new Map(rows.map(r => [r.table_name, r]));
  const verifiedTables: RlsCatalogEntry[] = [];

  for (const tableName of REQUIRED_RLS_TABLES) {
    const row = byTable.get(tableName);
    if (!row) {
      throw new Error(`RLS verification failed: required table "${tableName}" does not exist.`);
    }
    if (!row.rls_enabled || !row.rls_forced || row.policy_count < 1) {
      throw new Error(
        `RLS verification failed on "${tableName}": rls_enabled=${row.rls_enabled}, rls_forced=${row.rls_forced}, policies=${row.policy_count}.`
      );
    }
    verifiedTables.push({
      tableName,
      rlsEnabled: Boolean(row.rls_enabled),
      rlsForced: Boolean(row.rls_forced),
      policyCount: Number(row.policy_count),
    });
  }

  const trigResult = await executor.execute(sql`
    SELECT
      c.relname AS table_name,
      t.tgname AS trigger_name,
      t.tgenabled AS tg_enabled
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND NOT t.tgisinternal;
  `);

  const trigRows = extractRows<{
    table_name: string;
    trigger_name: string;
    tg_enabled: string;
  }>(trigResult);

  const verifiedTriggers: Array<{ tableName: string; triggerName: string; enabled: boolean }> = [];
  for (const req of REQUIRED_IMMUTABILITY_TRIGGERS) {
    const found = trigRows.find(
      t => t.table_name === req.tableName && t.trigger_name === req.triggerName
    );
    if (!found || found.tg_enabled === 'D') {
      throw new Error(
        `Immutability trigger verification failed: "${req.triggerName}" on "${req.tableName}" is missing or disabled.`
      );
    }
    verifiedTriggers.push({
      tableName: req.tableName,
      triggerName: req.triggerName,
      enabled: found.tg_enabled !== 'D',
    });
  }

  return { tables: verifiedTables, triggers: verifiedTriggers };
}

export interface RolePrivilegeReport {
  currentUser: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
  inheritedPrivilegedRoles: string[];
}

export async function assertConstrainedRuntimeRole(
  executor: Pick<TenantTx, 'execute'>
): Promise<RolePrivilegeReport> {
  const roleRes = await executor.execute(sql`
    SELECT
      current_user AS current_user_name,
      r.rolsuper AS rolsuper,
      r.rolbypassrls AS rolbypassrls
    FROM pg_roles r
    WHERE r.rolname = current_user;
  `);

  const roleRows = extractRows<{
    current_user_name: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>(roleRes);

  if (roleRows.length === 0) {
    throw new Error('Unable to inspect current_user in pg_roles.');
  }

  const active = roleRows[0];
  if (active.rolsuper) {
    throw new Error(
      `RLS-11 VIOLATION: Runtime DB role "${active.current_user_name}" has SUPERUSER privilege.`
    );
  }
  if (active.rolbypassrls) {
    throw new Error(
      `RLS-11 VIOLATION: Runtime DB role "${active.current_user_name}" has BYPASSRLS privilege.`
    );
  }

  const inheritedRes = await executor.execute(sql`
    WITH RECURSIVE role_tree AS (
      SELECT m.roleid
      FROM pg_auth_members m
      JOIN pg_roles cur ON cur.oid = m.member
      WHERE cur.rolname = current_user
      UNION
      SELECT m.roleid
      FROM pg_auth_members m
      JOIN role_tree rt ON rt.roleid = m.member
    )
    SELECT r.rolname
    FROM role_tree rt
    JOIN pg_roles r ON r.oid = rt.roleid
    WHERE r.rolsuper = true OR r.rolbypassrls = true OR r.rolcreaterole = true;
  `);

  const inheritedPrivileged = extractRows<{ rolname: string }>(inheritedRes).map(
    r => r.rolname
  );
  if (inheritedPrivileged.length > 0) {
    throw new Error(
      `RLS-11 VIOLATION: Runtime DB role "${active.current_user_name}" inherits privileged role(s): ${inheritedPrivileged.join(', ')}.`
    );
  }

  return {
    currentUser: active.current_user_name,
    rolsuper: Boolean(active.rolsuper),
    rolbypassrls: Boolean(active.rolbypassrls),
    inheritedPrivilegedRoles: inheritedPrivileged,
  };
}
