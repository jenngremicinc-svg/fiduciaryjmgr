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
  assertValidTenantId,
  TenantAuthorizationError,
} from '../db/tenantMembershipRepository.ts';
import {
  appendAuditRecordWithExecutor,
  createAuditRepository,
} from '../db/auditRepository.ts';
import {
  AuditPersistenceError,
  withTenantContext,
} from '../db/tenantContext.ts';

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

  async function authorizeOperation(input: AuthorizeOperationInput) {
    if (!input.uid || input.uid.trim().length === 0) {
      throw new TenantAuthorizationError('Missing authenticated identity subject.');
    }

    const safeTenantId = assertValidTenantId(input.tenantId);
    const actorUser = await upsertUserWithExecutor(database, input.uid, input.email);

    try {
      const membershipCtx = await withTenantContext(
        database,
        safeTenantId,
        { readOnly: !input.auditDecision },
        async tx => {
          const ctx = await assertActiveTenantMembershipWithExecutor(tx, {
            tenantId: safeTenantId,
            userId: actorUser.id,
            userStatus: actorUser.status,
          });

          if (!roleHasPermission(ctx.role, input.permission)) {
            throw new TenantAuthorizationError(
              `Forbidden: Role "${ctx.role}" lacks permission "${input.permission}" for tenant "${ctx.tenantId}".`
            );
          }

          if (input.auditDecision) {
            try {
              await appendAuditRecordWithExecutor(tx, {
                userId: actorUser.id,
                trustId: ctx.tenantId,
                actorId: input.uid,
                actorName: input.email || input.uid,
                action: 'AUTHORIZATION_GRANTED',
                ipAddress: input.ipAddress,
                metadata: {
                  permission: input.permission,
                  role: ctx.role,
                  resource: input.resource || null,
                },
              });
            } catch (auditErr) {
              throw new AuditPersistenceError(
                'Authorization denied fail-closed: failed to persist authorization grant audit record.',
                { cause: auditErr }
              );
            }
          }

          return ctx;
        }
      );

      return {
        user: actorUser,
        tenantId: membershipCtx.tenantId,
        role: membershipCtx.role,
        membership: membershipCtx.membership,
      };
    } catch (error) {
      if (error instanceof TenantAuthorizationError) {
        await auditRepo.appendTenantAuditLog({
          userId: actorUser.id,
          trustId: safeTenantId,
          actorId: input.uid,
          actorName: input.email || input.uid,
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
