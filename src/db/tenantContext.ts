/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Transaction-Local Tenant Context Executor (P0-A5-09)
 * Binds `app.current_tenant_id` strictly within transaction boundaries using
 * `set_config(..., true)` so pooled PostgreSQL connections never retain or leak
 * tenant context across commits, errors, or rollbacks.
 */

import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';
import { assertValidTenantId } from './tenantMembershipRepository.ts';

export type TenantDb = PgDatabase<PgQueryResultHKT, typeof schema>;
export type TenantTx = Pick<TenantDb, 'select' | 'insert' | 'update' | 'execute'>;

export interface TenantContextOptions {
  readOnly?: boolean;
  /**
   * When an upstream component passes a non-empty trust/tenant label (such as an
   * internal audit stream) that has already been validated, allow non-empty trimmed
   * strings when `allowArbitraryTrustId` is explicitly set; otherwise enforce strict
   * `TENANT_ID_PATTERN` via `assertValidTenantId`.
   */
  allowArbitraryTrustId?: boolean;
}

export class AuditPersistenceError extends Error {
  public readonly statusCode = 500;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AuditPersistenceError';
  }
}

export function resolveSafeTenantBinding(
  tenantId: string,
  allowArbitraryTrustId = false
): string {
  if (allowArbitraryTrustId) {
    const trimmed = (tenantId || '').trim();
    if (!trimmed) {
      throw new Error('Tenant/trust identifier must be non-empty.');
    }
    return trimmed;
  }
  return assertValidTenantId(tenantId);
}

/**
 * Executes `fn` inside a PostgreSQL transaction with transaction-local
 * `app.current_tenant_id` bound via `set_config(..., true)`.
 */
export async function withTenantContext<T>(
  database: TenantDb,
  tenantId: string,
  optionsOrFn: TenantContextOptions | ((tx: TenantTx) => Promise<T>),
  maybeFn?: (tx: TenantTx) => Promise<T>
): Promise<T> {
  const options: TenantContextOptions =
    typeof optionsOrFn === 'function' ? {} : optionsOrFn;
  const fn = typeof optionsOrFn === 'function' ? optionsOrFn : maybeFn;
  if (!fn) {
    throw new Error('withTenantContext requires a callback function.');
  }

  const safeTenantId = resolveSafeTenantBinding(
    tenantId,
    options.allowArbitraryTrustId
  );

  return database.transaction(async tx => {
    if (options.readOnly) {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
    }
    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${safeTenantId}, true)`
    );
    return fn(tx);
  });
}

/**
 * Reads the active transaction-local `app.current_tenant_id` GUC inside an executor.
 */
export async function readCurrentTenantContext(
  executor: Pick<TenantTx, 'execute'>
): Promise<string | null> {
  const result = await executor.execute(
    sql`SELECT NULLIF(current_setting('app.current_tenant_id', true), '') AS tenant_id`
  );
  const rows = extractRows<{ tenant_id?: string | null }>(result);
  const val = rows[0]?.tenant_id;
  return typeof val === 'string' && val.length > 0 ? val : null;
}

export function extractRows<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) {
      return rows as T[];
    }
  }
  return [];
}
