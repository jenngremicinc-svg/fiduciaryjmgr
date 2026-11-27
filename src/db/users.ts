/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PostgreSQL Identity, Server-Controlled Tenant Authority, Bootstrap & Role Audit (P0-02 & P0-03)
 *
 * Identity (`users`) is strictly separated from tenant authority (`tenant_memberships`).
 * New users always default to least-privilege `AUDITOR_READONLY` with zero implicit email-based
 * admin grants. Tenant authorization resolves strictly from active `tenant_memberships` rows
 * or verified Firebase custom admin claims, with all role changes logged to both
 * `role_audit_events` and the append-only `fiduciary_audit_logs` chain.
 */

import crypto from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { roleAuditEvents, tenantMemberships, users } from './schema.ts';
import { appendAuditRecordWithExecutor } from './auditRepository.ts';

export type ServerFiduciaryRole =
  | 'FIDUCIARY_ADMIN'
  | 'FIDUCIARY_OPERATOR'
  | 'FIDUCIARY_APPROVER'
  | 'AUDITOR_READONLY';

export type MembershipStatus = 'ACTIVE' | 'REVOKED';

export type AuthorityDb = PgDatabase<PgQueryResultHKT, typeof schema>;
type AuthorityTx = Pick<AuthorityDb, 'select' | 'insert' | 'update' | 'execute'>;

const ALLOWED_ROLES: readonly ServerFiduciaryRole[] = [
  'FIDUCIARY_ADMIN',
  'FIDUCIARY_OPERATOR',
  'FIDUCIARY_APPROVER',
  'AUDITOR_READONLY',
];

export const TENANT_ID_PATTERN = /^[a-zA-Z0-9_-]{2,128}$/;

export class TenantAuthorizationError extends Error {
  public readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'TenantAuthorizationError';
  }
}

export class BootstrapError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'BootstrapError';
    this.statusCode = statusCode;
  }
}

export class RoleManagementError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'RoleManagementError';
    this.statusCode = statusCode;
  }
}

export function assertValidTenantId(tenantId: string): string {
  const normalized = (tenantId || '').trim();
  if (!TENANT_ID_PATTERN.test(normalized)) {
    throw new TenantAuthorizationError('Invalid or missing tenant identifier.');
  }
  return normalized;
}

function roleMatchesAllowed(
  role: ServerFiduciaryRole,
  allowedRoles: readonly ServerFiduciaryRole[]
): boolean {
  if (role === 'FIDUCIARY_ADMIN') return true;
  return allowedRoles.includes(role);
}

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

async function upsertUserWithExecutor(
  executor: AuthorityTx,
  uid: string,
  email: string
) {
  const safeEmail = (email || '').trim().toLowerCase();
  const existing = await executor.select().from(users).where(eq(users.uid, uid));
  if (existing.length > 0) {
    if (existing[0].email !== safeEmail && safeEmail) {
      const updated = await executor
        .update(users)
        .set({ email: safeEmail })
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated[0];
    }
    return existing[0];
  }

  const inserted = await executor
    .insert(users)
    .values({
      uid,
      email: safeEmail,
      role: 'AUDITOR_READONLY',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: safeEmail },
    })
    .returning();

  return inserted[0];
}

export function createAuthorityRepository(database: AuthorityDb = db) {
  async function getOrCreateUser(uid: string, email: string) {
    try {
      return await upsertUserWithExecutor(database, uid, email);
    } catch (error) {
      console.error('Database user upsert failed:', error);
      throw new Error('Failed to synchronize user record. Please try again later.', {
        cause: error,
      });
    }
  }

  async function getUserByUid(uid: string) {
    try {
      const rows = await database.select().from(users).where(eq(users.uid, uid));
      return rows[0] ?? null;
    } catch (error) {
      console.error('Database user lookup failed:', error);
      throw new Error('Failed to fetch user profile. Please try again later.', {
        cause: error,
      });
    }
  }

  async function authorizeTenantActorWithExecutor(
    executor: AuthorityTx,
    params: {
      uid: string;
      email: string;
      tenantId: string;
      allowedRoles: readonly ServerFiduciaryRole[];
      claimedAdmin?: boolean;
    }
  ) {
    const safeTenantId = assertValidTenantId(params.tenantId);
    const user = await upsertUserWithExecutor(executor, params.uid, params.email);

    const memberships = await executor
      .select()
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.tenantId, safeTenantId),
          eq(tenantMemberships.userId, user.id)
        )
      )
      .limit(1);

    if (memberships.length > 0) {
      const membership = memberships[0];
      if (membership.status !== 'ACTIVE') {
        throw new TenantAuthorizationError(
          `Forbidden: Membership for tenant "${safeTenantId}" is ${membership.status}.`
        );
      }
      const role = membership.role as ServerFiduciaryRole;
      if (!roleMatchesAllowed(role, params.allowedRoles)) {
        throw new TenantAuthorizationError(
          `Forbidden: Role "${role}" lacks required capability for tenant "${safeTenantId}".`
        );
      }
      return {
        user,
        tenantId: safeTenantId,
        role,
        viaClaim: false,
      };
    }

    if (params.claimedAdmin === true) {
      return {
        user,
        tenantId: safeTenantId,
        role: 'FIDUCIARY_ADMIN' as ServerFiduciaryRole,
        viaClaim: true,
      };
    }

    throw new TenantAuthorizationError(
      `Forbidden: Actor lacks active membership for tenant "${safeTenantId}".`
    );
  }

  async function authorizeTenantActor(params: {
    uid: string;
    email: string;
    tenantId: string;
    allowedRoles: readonly ServerFiduciaryRole[];
    claimedAdmin?: boolean;
  }) {
    return authorizeTenantActorWithExecutor(database, params);
  }

  async function bootstrapInitialTenantAdmin(params: {
    uid: string;
    email: string;
    tenantId: string;
    bootstrapToken: string;
    ipAddress: string;
    expectedTokenOverride?: string;
  }) {
    const safeTenantId = assertValidTenantId(params.tenantId);
    const expectedToken =
      params.expectedTokenOverride ?? process.env.ADMIN_BOOTSTRAP_TOKEN ?? '';

    if (!expectedToken || expectedToken.trim().length < 16) {
      throw new BootstrapError(
        'Server admin bootstrap token is not configured.',
        503
      );
    }

    if (
      !params.bootstrapToken ||
      !constantTimeTokenMatch(params.bootstrapToken, expectedToken)
    ) {
      throw new BootstrapError('Invalid admin bootstrap token.', 403);
    }

    return database.transaction(async tx => {
      const lockKey = `bootstrap:${safeTenantId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

      const existingAdmins = await tx
        .select()
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, safeTenantId),
            eq(tenantMemberships.role, 'FIDUCIARY_ADMIN'),
            eq(tenantMemberships.status, 'ACTIVE')
          )
        )
        .limit(1);

      if (existingAdmins.length > 0) {
        throw new BootstrapError(
          `Tenant "${safeTenantId}" already has an active FIDUCIARY_ADMIN; bootstrap is disabled.`,
          409
        );
      }

      const actorUser = await upsertUserWithExecutor(tx, params.uid, params.email);
      const existingMembership = await tx
        .select()
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, safeTenantId),
            eq(tenantMemberships.userId, actorUser.id)
          )
        )
        .limit(1);

      const previousRole = existingMembership[0]?.role ?? null;
      const now = new Date();

      const membershipRows = await tx
        .insert(tenantMemberships)
        .values({
          userId: actorUser.id,
          tenantId: safeTenantId,
          role: 'FIDUCIARY_ADMIN',
          status: 'ACTIVE',
          grantedBy: params.uid,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [tenantMemberships.tenantId, tenantMemberships.userId],
          set: {
            role: 'FIDUCIARY_ADMIN',
            status: 'ACTIVE',
            grantedBy: params.uid,
            updatedAt: now,
          },
        })
        .returning();

      const roleEventRows = await tx
        .insert(roleAuditEvents)
        .values({
          targetUserId: actorUser.id,
          targetTenantId: safeTenantId,
          actorUserId: actorUser.id,
          previousRole,
          newRole: 'FIDUCIARY_ADMIN',
          reason: 'SERVER_ADMIN_BOOTSTRAP',
          createdAt: now,
        })
        .returning();

      await appendAuditRecordWithExecutor(tx, {
        userId: actorUser.id,
        trustId: safeTenantId,
        actorId: params.uid,
        actorName: params.email || params.uid,
        action: 'TENANT_ADMIN_BOOTSTRAPPED',
        ipAddress: params.ipAddress,
        metadata: {
          targetUid: params.uid,
          previousRole,
          newRole: 'FIDUCIARY_ADMIN',
          roleAuditEventId: roleEventRows[0].id,
        },
      });

      return {
        membership: membershipRows[0],
        roleAuditEvent: roleEventRows[0],
      };
    });
  }

  async function grantOrUpdateTenantRole(params: {
    actorUid: string;
    actorEmail: string;
    actorClaimedAdmin?: boolean;
    tenantId: string;
    targetUid: string;
    targetEmail: string;
    newRole: ServerFiduciaryRole;
    status?: MembershipStatus;
    reason: string;
    ipAddress: string;
  }) {
    const safeTenantId = assertValidTenantId(params.tenantId);
    if (!ALLOWED_ROLES.includes(params.newRole)) {
      throw new RoleManagementError(`Unsupported fiduciary role: ${String(params.newRole)}`, 400);
    }
    const status: MembershipStatus = params.status ?? 'ACTIVE';
    if (status !== 'ACTIVE' && status !== 'REVOKED') {
      throw new RoleManagementError(`Invalid membership status: ${String(status)}`, 400);
    }
    const cleanReason = (params.reason || '').trim();
    if (cleanReason.length < 5) {
      throw new RoleManagementError('Role updates require a documented reason (>= 5 chars).', 400);
    }
    if (!params.targetUid || params.targetUid.trim().length < 2) {
      throw new RoleManagementError('Target user UID is required.', 400);
    }

    return database.transaction(async tx => {
      const authorizedActor = await authorizeTenantActorWithExecutor(tx, {
        uid: params.actorUid,
        email: params.actorEmail,
        tenantId: safeTenantId,
        allowedRoles: ['FIDUCIARY_ADMIN'],
        claimedAdmin: params.actorClaimedAdmin,
      });

      const targetUser = await upsertUserWithExecutor(
        tx,
        params.targetUid.trim(),
        params.targetEmail
      );

      const existingMembership = await tx
        .select()
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, safeTenantId),
            eq(tenantMemberships.userId, targetUser.id)
          )
        )
        .limit(1);

      const previousRole = existingMembership[0]?.role ?? null;
      const now = new Date();

      const membershipRows = await tx
        .insert(tenantMemberships)
        .values({
          userId: targetUser.id,
          tenantId: safeTenantId,
          role: params.newRole,
          status,
          grantedBy: params.actorUid,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [tenantMemberships.tenantId, tenantMemberships.userId],
          set: {
            role: params.newRole,
            status,
            grantedBy: params.actorUid,
            updatedAt: now,
          },
        })
        .returning();

      const recordedNewRole = status === 'REVOKED' ? 'REVOKED' : params.newRole;

      const roleEventRows = await tx
        .insert(roleAuditEvents)
        .values({
          targetUserId: targetUser.id,
          targetTenantId: safeTenantId,
          actorUserId: authorizedActor.user.id,
          previousRole,
          newRole: recordedNewRole,
          reason: cleanReason,
          createdAt: now,
        })
        .returning();

      await appendAuditRecordWithExecutor(tx, {
        userId: authorizedActor.user.id,
        trustId: safeTenantId,
        actorId: params.actorUid,
        actorName: params.actorEmail || params.actorUid,
        action: status === 'REVOKED' ? 'TENANT_ROLE_REVOKED' : 'TENANT_ROLE_GRANTED',
        ipAddress: params.ipAddress,
        metadata: {
          targetUid: targetUser.uid,
          previousRole,
          newRole: recordedNewRole,
          reason: cleanReason,
          roleAuditEventId: roleEventRows[0].id,
        },
      });

      return {
        membership: membershipRows[0],
        roleAuditEvent: roleEventRows[0],
      };
    });
  }

  async function listRoleAuditEvents(tenantId: string) {
    const safeTenantId = assertValidTenantId(tenantId);
    return database
      .select({
        id: roleAuditEvents.id,
        targetUserId: roleAuditEvents.targetUserId,
        targetTenantId: roleAuditEvents.targetTenantId,
        actorUserId: roleAuditEvents.actorUserId,
        previousRole: roleAuditEvents.previousRole,
        newRole: roleAuditEvents.newRole,
        reason: roleAuditEvents.reason,
        createdAt: roleAuditEvents.createdAt,
      })
      .from(roleAuditEvents)
      .where(eq(roleAuditEvents.targetTenantId, safeTenantId))
      .orderBy(desc(roleAuditEvents.id));
  }

  async function listTenantMemberships(tenantId: string) {
    const safeTenantId = assertValidTenantId(tenantId);
    return database
      .select({
        id: tenantMemberships.id,
        tenantId: tenantMemberships.tenantId,
        userId: tenantMemberships.userId,
        uid: users.uid,
        email: users.email,
        role: tenantMemberships.role,
        status: tenantMemberships.status,
        grantedBy: tenantMemberships.grantedBy,
        updatedAt: tenantMemberships.updatedAt,
      })
      .from(tenantMemberships)
      .innerJoin(users, eq(tenantMemberships.userId, users.id))
      .where(eq(tenantMemberships.tenantId, safeTenantId))
      .orderBy(desc(tenantMemberships.id));
  }

  return {
    getOrCreateUser,
    getUserByUid,
    authorizeTenantActor,
    bootstrapInitialTenantAdmin,
    grantOrUpdateTenantRole,
    listRoleAuditEvents,
    listTenantMemberships,
  };
}

const defaultAuthorityRepo = createAuthorityRepository(db);

export const getOrCreateUser = defaultAuthorityRepo.getOrCreateUser;
export const getUserByUid = defaultAuthorityRepo.getUserByUid;
export const authorizeTenantActor = defaultAuthorityRepo.authorizeTenantActor;
export const bootstrapInitialTenantAdmin = defaultAuthorityRepo.bootstrapInitialTenantAdmin;
export const grantOrUpdateTenantRole = defaultAuthorityRepo.grantOrUpdateTenantRole;
export const listRoleAuditEvents = defaultAuthorityRepo.listRoleAuditEvents;
export const listTenantMemberships = defaultAuthorityRepo.listTenantMemberships;
