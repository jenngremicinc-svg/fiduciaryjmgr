/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Controlled Fiduciary Roles & Bootstrap Repository (AUTH-03, AUTH-07, AUTH-08, AUTH-11, AUTH-12)
 * Manages one-time server bootstrap, admin-controlled role assignment/revocation/removal,
 * user account suspension, and persistent role & authorization audit trails.
 */

import crypto from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { roleAuditEvents, tenantMemberships, users } from './schema.ts';
import {
  type ServerFiduciaryRole,
  type UserAccountStatus,
  upsertUserWithExecutor,
} from './users.ts';
import {
  assertActiveTenantMembershipWithExecutor,
  assertValidTenantId,
  findTenantMembershipWithExecutor,
  type MembershipStatus,
  TenantAuthorizationError,
} from './tenantMembershipRepository.ts';
import { appendAuditRecordWithExecutor } from './auditRepository.ts';
import { withTenantContext } from './tenantContext.ts';

export type RolesDb = PgDatabase<PgQueryResultHKT, typeof schema>;

const ALLOWED_ROLES: readonly ServerFiduciaryRole[] = [
  'FIDUCIARY_ADMIN',
  'FIDUCIARY_OPERATOR',
  'FIDUCIARY_APPROVER',
  'AUDITOR_READONLY',
];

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

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export function createRolesRepository(database: RolesDb = db) {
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
      await tx.execute(
        sql`SELECT set_config('app.current_tenant_id', ${safeTenantId}, true)`
      );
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
      if (actorUser.status !== 'ACTIVE') {
        throw new TenantAuthorizationError('Forbidden: User account is suspended.');
      }

      const existingMembership = await findTenantMembershipWithExecutor(
        tx,
        safeTenantId,
        actorUser.id
      );

      const previousRole = existingMembership?.role ?? null;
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
    if (status !== 'ACTIVE' && status !== 'REVOKED' && status !== 'REMOVED') {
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
      await tx.execute(
        sql`SELECT set_config('app.current_tenant_id', ${safeTenantId}, true)`
      );
      const actorUser = await upsertUserWithExecutor(tx, params.actorUid, params.actorEmail);
      const actorMembership = await assertActiveTenantMembershipWithExecutor(tx, {
        tenantId: safeTenantId,
        userId: actorUser.id,
        userStatus: actorUser.status,
      });

      if (actorMembership.role !== 'FIDUCIARY_ADMIN') {
        throw new TenantAuthorizationError(
          `Forbidden: Role "${actorMembership.role}" cannot administer tenant roles.`
        );
      }

      const targetUser = await upsertUserWithExecutor(
        tx,
        params.targetUid.trim(),
        params.targetEmail
      );

      const existingMembership = await findTenantMembershipWithExecutor(
        tx,
        safeTenantId,
        targetUser.id
      );

      const previousRole = existingMembership?.role ?? null;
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

      const recordedNewRole =
        status === 'REVOKED'
          ? 'REVOKED'
          : status === 'REMOVED'
            ? 'REMOVED'
            : params.newRole;

      const roleEventRows = await tx
        .insert(roleAuditEvents)
        .values({
          targetUserId: targetUser.id,
          targetTenantId: safeTenantId,
          actorUserId: actorUser.id,
          previousRole,
          newRole: recordedNewRole,
          reason: cleanReason,
          createdAt: now,
        })
        .returning();

      const auditAction =
        status === 'REVOKED'
          ? 'TENANT_ROLE_REVOKED'
          : status === 'REMOVED'
            ? 'TENANT_MEMBER_REMOVED'
            : 'TENANT_ROLE_GRANTED';

      await appendAuditRecordWithExecutor(tx, {
        userId: actorUser.id,
        trustId: safeTenantId,
        actorId: params.actorUid,
        actorName: params.actorEmail || params.actorUid,
        action: auditAction,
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

  async function updateUserSuspensionInTenant(params: {
    actorUid: string;
    actorEmail: string;
    tenantId: string;
    targetUid: string;
    status: UserAccountStatus;
    reason: string;
    ipAddress: string;
  }) {
    const safeTenantId = assertValidTenantId(params.tenantId);
    if (params.status !== 'ACTIVE' && params.status !== 'SUSPENDED') {
      throw new RoleManagementError(`Invalid user status: ${String(params.status)}`, 400);
    }
    const cleanReason = (params.reason || '').trim();
    if (cleanReason.length < 5) {
      throw new RoleManagementError('User status update requires a documented reason (>= 5 chars).', 400);
    }

    return database.transaction(async tx => {
      await tx.execute(
        sql`SELECT set_config('app.current_tenant_id', ${safeTenantId}, true)`
      );
      const actorUser = await upsertUserWithExecutor(tx, params.actorUid, params.actorEmail);
      const actorMembership = await assertActiveTenantMembershipWithExecutor(tx, {
        tenantId: safeTenantId,
        userId: actorUser.id,
        userStatus: actorUser.status,
      });
      if (actorMembership.role !== 'FIDUCIARY_ADMIN') {
        throw new TenantAuthorizationError(
          `Forbidden: Role "${actorMembership.role}" cannot suspend or reactivate users.`
        );
      }

      const targetRows = await tx
        .select()
        .from(users)
        .where(eq(users.uid, params.targetUid.trim()))
        .limit(1);
      if (targetRows.length === 0) {
        throw new RoleManagementError('Target user not found.', 404);
      }

      const targetMembership = await findTenantMembershipWithExecutor(
        tx,
        safeTenantId,
        targetRows[0].id
      );
      if (!targetMembership) {
        throw new TenantAuthorizationError(
          `Target user "${params.targetUid}" is not a member of tenant "${safeTenantId}".`
        );
      }

      const updated = await tx
        .update(users)
        .set({ status: params.status })
        .where(eq(users.id, targetRows[0].id))
        .returning();

      await appendAuditRecordWithExecutor(tx, {
        userId: actorUser.id,
        trustId: safeTenantId,
        actorId: params.actorUid,
        actorName: params.actorEmail || params.actorUid,
        action: params.status === 'SUSPENDED' ? 'USER_ACCOUNT_SUSPENDED' : 'USER_ACCOUNT_REACTIVATED',
        ipAddress: params.ipAddress,
        metadata: {
          targetUid: targetRows[0].uid,
          previousStatus: targetRows[0].status,
          newStatus: params.status,
          reason: cleanReason,
        },
      });

      return updated[0];
    });
  }

  async function listRoleAuditEvents(tenantId: string) {
    const safeTenantId = assertValidTenantId(tenantId);
    return withTenantContext(database, safeTenantId, { readOnly: true }, async tx =>
      tx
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
        .orderBy(desc(roleAuditEvents.id))
    );
  }

  return {
    bootstrapInitialTenantAdmin,
    grantOrUpdateTenantRole,
    updateUserSuspensionInTenant,
    listRoleAuditEvents,
  };
}

const defaultRolesRepo = createRolesRepository(db);

export const bootstrapInitialTenantAdmin = defaultRolesRepo.bootstrapInitialTenantAdmin;
export const grantOrUpdateTenantRole = defaultRolesRepo.grantOrUpdateTenantRole;
export const updateUserSuspensionInTenant = defaultRolesRepo.updateUserSuspensionInTenant;
export const listRoleAuditEvents = defaultRolesRepo.listRoleAuditEvents;
