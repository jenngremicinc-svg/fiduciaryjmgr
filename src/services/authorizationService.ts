/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Centralized Fiduciary Permission Policy Engine (AUTH-03..AUTH-12)
 * Evaluates verified identity -> account status (ACTIVE) -> authoritative
 * tenant membership (ACTIVE) -> server-controlled role -> granular permission.
 * Fails closed on any missing, ambiguous, suspended, or revoked state, and
 * persists durable authorization decision evidence in fiduciary_audit_logs.
 */

import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import {
  type ServerFiduciaryRole,
  upsertUserWithExecutor,
} from '../db/users.ts';
import {
  assertActiveTenantMembershipWithExecutor,
  TenantAuthorizationError,
} from '../db/tenantMembershipRepository.ts';
import { createAuditRepository } from '../db/auditRepository.ts';

export type AuthzDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export type FiduciaryPermission =
  | 'LEDGER_ACCOUNT_READ'
  | 'LEDGER_ACCOUNT_WRITE'
  | 'LEDGER_ENTRY_READ'
  | 'LEDGER_ENTRY_SUBMIT'
  | 'LEDGER_ENTRY_APPROVE'
  | 'LEDGER_ENTRY_REVERSE'
  | 'LEDGER_EXPORT'
  | 'FX_WORKFLOW_EXECUTE'
  | 'RETENTION_READ'
  | 'RETENTION_WRITE'
  | 'DOCUMENT_EXPORT'
  | 'AUDIT_READ'
  | 'ROLE_ADMINISTER';

const ROLE_PERMISSION_MATRIX: Record<ServerFiduciaryRole, readonly FiduciaryPermission[]> = {
  FIDUCIARY_ADMIN: [
    'LEDGER_ACCOUNT_READ',
    'LEDGER_ACCOUNT_WRITE',
    'LEDGER_ENTRY_READ',
    'LEDGER_ENTRY_SUBMIT',
    'LEDGER_ENTRY_APPROVE',
    'LEDGER_ENTRY_REVERSE',
    'LEDGER_EXPORT',
    'FX_WORKFLOW_EXECUTE',
    'RETENTION_READ',
    'RETENTION_WRITE',
    'DOCUMENT_EXPORT',
    'AUDIT_READ',
    'ROLE_ADMINISTER',
  ],
  FIDUCIARY_OPERATOR: [
    'LEDGER_ACCOUNT_READ',
    'LEDGER_ACCOUNT_WRITE',
    'LEDGER_ENTRY_READ',
    'LEDGER_ENTRY_SUBMIT',
    'LEDGER_EXPORT',
    'FX_WORKFLOW_EXECUTE',
    'RETENTION_READ',
    'RETENTION_WRITE',
    'DOCUMENT_EXPORT',
    'AUDIT_READ',
  ],
  FIDUCIARY_APPROVER: [
    'LEDGER_ACCOUNT_READ',
    'LEDGER_ENTRY_READ',
    'LEDGER_ENTRY_APPROVE',
    'LEDGER_ENTRY_REVERSE',
    'LEDGER_EXPORT',
    'RETENTION_READ',
    'DOCUMENT_EXPORT',
    'AUDIT_READ',
  ],
  AUDITOR_READONLY: [
    'LEDGER_ACCOUNT_READ',
    'LEDGER_ENTRY_READ',
    'LEDGER_EXPORT',
    'RETENTION_READ',
    'DOCUMENT_EXPORT',
    'AUDIT_READ',
  ],
};

export function roleHasPermission(
  role: ServerFiduciaryRole,
  permission: FiduciaryPermission
): boolean {
  const granted = ROLE_PERMISSION_MATRIX[role];
  if (!granted) return false;
  return granted.includes(permission);
}

export interface AuthorizeOperationInput {
  uid: string;
  email: string;
  tenantId: string;
  permission: FiduciaryPermission;
  ipAddress: string;
  resource?: string;
  auditDecision?: boolean;
}

export function createAuthorizationService(database: AuthzDb = db) {
  const auditRepo = createAuditRepository(database);

  async function recordAuthzAuditSafe(params: {
    userId: number;
    uid: string;
    email: string;
    tenantId: string;
    action: 'AUTHORIZATION_GRANTED' | 'TENANT_ACCESS_DENIED';
    ipAddress: string;
    metadata: Record<string, unknown>;
  }) {
    try {
      await auditRepo.appendTenantAuditLog({
        userId: params.userId,
        trustId: params.tenantId,
        actorId: params.uid,
        actorName: params.email || params.uid,
        action: params.action,
        ipAddress: params.ipAddress,
        metadata: params.metadata,
      });
    } catch (auditErr) {
      console.error('Failed to persist authorization decision audit:', auditErr);
    }
  }

  async function authorizeOperation(input: AuthorizeOperationInput) {
    if (!input.uid || input.uid.trim().length === 0) {
      throw new TenantAuthorizationError('Missing authenticated identity subject.');
    }

    const actorUser = await upsertUserWithExecutor(database, input.uid, input.email);

    try {
      const membershipCtx = await assertActiveTenantMembershipWithExecutor(database, {
        tenantId: input.tenantId,
        userId: actorUser.id,
        userStatus: actorUser.status,
      });

      if (!roleHasPermission(membershipCtx.role, input.permission)) {
        throw new TenantAuthorizationError(
          `Forbidden: Role "${membershipCtx.role}" lacks permission "${input.permission}" for tenant "${membershipCtx.tenantId}".`
        );
      }

      if (input.auditDecision) {
        await recordAuthzAuditSafe({
          userId: actorUser.id,
          uid: input.uid,
          email: input.email,
          tenantId: membershipCtx.tenantId,
          action: 'AUTHORIZATION_GRANTED',
          ipAddress: input.ipAddress,
          metadata: {
            permission: input.permission,
            role: membershipCtx.role,
            resource: input.resource || null,
          },
        });
      }

      return {
        user: actorUser,
        tenantId: membershipCtx.tenantId,
        role: membershipCtx.role,
        membership: membershipCtx.membership,
      };
    } catch (error) {
      if (error instanceof TenantAuthorizationError) {
        await recordAuthzAuditSafe({
          userId: actorUser.id,
          uid: input.uid,
          email: input.email,
          tenantId: input.tenantId,
          action: 'TENANT_ACCESS_DENIED',
          ipAddress: input.ipAddress,
          metadata: {
            permission: input.permission,
            resource: input.resource || null,
            userStatus: actorUser.status,
            reason: error.message,
          },
        });
      }
      throw error;
    }
  }

  return {
    authorizeOperation,
    roleHasPermission,
  };
}

const defaultAuthorizationService = createAuthorizationService(db);

export const authorizeOperation = defaultAuthorizationService.authorizeOperation;
