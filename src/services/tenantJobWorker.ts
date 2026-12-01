/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Tenant Background Job Worker (TEN-13)
 * Guarantees that asynchronous/background worker tasks execute strictly
 * within verified tenant boundaries, establishing `SET LOCAL app.current_tenant_id`
 * and recording tamper-evident audit logs for job lifecycle events.
 */

import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { assertValidTenantId, TenantAuthorizationError } from '../db/tenantMembershipRepository.ts';
import { createUserRepository } from '../db/users.ts';
import {
  appendAuditRecordWithExecutor,
  createAuditRepository,
} from '../db/auditRepository.ts';
import {
  createAuthorizationService,
  type FiduciaryPermission,
} from './authorizationService.ts';
import { AuditPersistenceError } from '../db/tenantContext.ts';

export type WorkerDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface ExecuteTenantJobInput<T> {
  tenantId: string;
  actorUid: string;
  actorEmail: string;
  jobName: string;
  requiredPermission?: FiduciaryPermission;
  ipAddress?: string;
  metadata?: Record<string, unknown>;
  task: (tx: any) => Promise<T>;
}

export interface TenantJobResult<T> {
  jobName: string;
  tenantId: string;
  executedBy: string;
  success: boolean;
  result?: T;
  error?: string;
}

export function createTenantJobWorker(database: WorkerDb = db) {
  const userRepo = createUserRepository(database);
  const auditRepo = createAuditRepository(database);
  const authzService = createAuthorizationService(database);

  async function executeJob<T>(input: ExecuteTenantJobInput<T>): Promise<TenantJobResult<T>> {
    const tenantId = assertValidTenantId(input.tenantId);
    const actorUid = (input.actorUid || '').trim();
    const actorEmail = (input.actorEmail || '').trim();
    const jobName = (input.jobName || '').trim();
    const ipAddress = input.ipAddress || '127.0.0.1';
    const permission = input.requiredPermission || 'LEDGER_ENTRY_READ';

    if (!jobName) {
      throw new Error('jobName is required for background worker execution.');
    }

    const actor = await userRepo.getOrCreateUser(actorUid, actorEmail);

    // 1. Verify tenant authority and permissions before job execution
    try {
      await authzService.authorizeOperation({
        uid: actorUid,
        email: actorEmail,
        tenantId,
        permission,
        ipAddress,
        resource: `WORKER_JOB:${jobName}`,
        auditDecision: false,
      });
    } catch (authError) {
      // Record unauthorized background worker execution attempt
      await auditRepo.appendTenantAuditLog({
        userId: actor.id,
        trustId: tenantId,
        actorId: actorUid,
        actorName: actorEmail || actorUid,
        action: 'BACKGROUND_JOB_UNAUTHORIZED',
        ipAddress,
        metadata: {
          jobName,
          permission,
          error: authError instanceof Error ? authError.message : 'Unauthorized worker task',
          ...(input.metadata || {}),
        },
      });
      throw authError;
    }

    // 2. Execute task inside transaction with SET LOCAL app.current_tenant_id
    try {
      const output = await database.transaction(async tx => {
        await tx.execute(
          sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
        );

        await appendAuditRecordWithExecutor(tx, {
          userId: actor.id,
          trustId: tenantId,
          actorId: actorUid,
          actorName: actorEmail || actorUid,
          action: 'BACKGROUND_JOB_STARTED',
          ipAddress,
          metadata: {
            jobName,
            ...(input.metadata || {}),
          },
        });

        const taskResult = await input.task(tx);

        await appendAuditRecordWithExecutor(tx, {
          userId: actor.id,
          trustId: tenantId,
          actorId: actorUid,
          actorName: actorEmail || actorUid,
          action: 'BACKGROUND_JOB_COMPLETED',
          ipAddress,
          metadata: {
            jobName,
            ...(input.metadata || {}),
          },
        });

        return taskResult;
      });

      return {
        jobName,
        tenantId,
        executedBy: actorUid,
        success: true,
        result: output,
      };
    } catch (taskError) {
      const errorMsg = taskError instanceof Error ? taskError.message : 'Job execution failed';

      // Persist failure record in a separate transaction so audit survives rollback
      try {
        await auditRepo.appendTenantAuditLog({
          userId: actor.id,
          trustId: tenantId,
          actorId: actorUid,
          actorName: actorEmail || actorUid,
          action: 'BACKGROUND_JOB_FAILED',
          ipAddress,
          metadata: {
            jobName,
            error: errorMsg,
            ...(input.metadata || {}),
          },
        });
      } catch (logErr) {
        if (logErr instanceof AuditPersistenceError) {
          throw logErr;
        }
        throw new AuditPersistenceError('Failed to record background job failure audit log.', {
          cause: logErr,
        });
      }

      throw taskError;
    }
  }

  return {
    executeJob,
  };
}

export const defaultTenantJobWorker = createTenantJobWorker(db);
