/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Authoritative PostgreSQL Tenant Membership Repository (AUTH-05, AUTH-10, AUTH-12)
 * Resolves and validates tenant membership strictly from authoritative PostgreSQL records.
 */

import { and, desc, eq } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { tenantMemberships, users } from './schema.ts';
import { withTenantContext } from './tenantContext.ts';
import type { IdentityTx, ServerFiduciaryRole } from './users.ts';

export type MembershipStatus = 'ACTIVE' | 'REVOKED' | 'REMOVED';
export type MembershipDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export const TENANT_ID_PATTERN = /^[a-zA-Z0-9_-]{2,128}$/;

export class TenantAuthorizationError extends Error {
  public readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'TenantAuthorizationError';
  }
}

export function assertValidTenantId(tenantId: string): string {
  const normalized = (tenantId || '').trim();
  if (!TENANT_ID_PATTERN.test(normalized)) {
    throw new TenantAuthorizationError('Invalid or missing tenant identifier.');
  }
  return normalized;
}

export async function findTenantMembershipWithExecutor(
  executor: IdentityTx,
  tenantId: string,
  userId: number
) {
  const safeTenantId = assertValidTenantId(tenantId);
  const rows = await executor
    .select()
    .from(tenantMemberships)
    .where(
      and(
        eq(tenantMemberships.tenantId, safeTenantId),
        eq(tenantMemberships.userId, userId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function assertActiveTenantMembershipWithExecutor(
  executor: IdentityTx,
  params: {
    tenantId: string;
    userId: number;
    userStatus: string;
  }
) {
  if (params.userStatus !== 'ACTIVE') {
    throw new TenantAuthorizationError('Forbidden: User account is suspended.');
  }

  const safeTenantId = assertValidTenantId(params.tenantId);
  const membership = await findTenantMembershipWithExecutor(
    executor,
    safeTenantId,
    params.userId
  );

  if (!membership) {
    throw new TenantAuthorizationError(
      `Forbidden: Actor lacks active membership for tenant "${safeTenantId}".`
    );
  }

  if (membership.status !== 'ACTIVE') {
    throw new TenantAuthorizationError(
      `Forbidden: Membership for tenant "${safeTenantId}" is ${membership.status}.`
    );
  }

  return {
    membership,
    tenantId: safeTenantId,
    role: membership.role as ServerFiduciaryRole,
  };
}

export function createTenantMembershipRepository(database: MembershipDb = db) {
  async function getTenantMembership(tenantId: string, userId: number) {
    const safeTenantId = assertValidTenantId(tenantId);
    return withTenantContext(database, safeTenantId, { readOnly: true }, async tx =>
      findTenantMembershipWithExecutor(tx, safeTenantId, userId)
    );
  }

  async function listTenantMemberships(tenantId: string) {
    const safeTenantId = assertValidTenantId(tenantId);
    return withTenantContext(database, safeTenantId, { readOnly: true }, async tx =>
      tx
        .select({
          id: tenantMemberships.id,
          tenantId: tenantMemberships.tenantId,
          userId: tenantMemberships.userId,
          uid: users.uid,
          email: users.email,
          userStatus: users.status,
          role: tenantMemberships.role,
          status: tenantMemberships.status,
          grantedBy: tenantMemberships.grantedBy,
          updatedAt: tenantMemberships.updatedAt,
        })
        .from(tenantMemberships)
        .innerJoin(users, eq(tenantMemberships.userId, users.id))
        .where(eq(tenantMemberships.tenantId, safeTenantId))
        .orderBy(desc(tenantMemberships.id))
    );
  }

  return {
    getTenantMembership,
    listTenantMemberships,
  };
}

const defaultMembershipRepo = createTenantMembershipRepository(db);

export const getTenantMembership = defaultMembershipRepo.getTenantMembership;
export const listTenantMemberships = defaultMembershipRepo.listTenantMemberships;
