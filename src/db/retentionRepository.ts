/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Retention Registry Repository (Drizzle ORM)
 * Scoped strictly to tenantId with fail-closed RLS context binding.
 */

import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { retentionRegistry } from './schema.ts';
import { withTenantContext } from './tenantContext.ts';
import { createUserRepository } from './users.ts';

export type RetentionDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface RegistryRecordInput {
  documentId: string;
  title: string;
  documentType: string;
  retentionDomain: string;
  policyCode: string;
  effectiveDate: string;
  scheduledDeletionDate: string | null;
  legalHoldOverride: boolean;
}

export function createRetentionRepository(database: RetentionDb = db) {
  const userRepo = createUserRepository(database);

  async function getTenantRetentionRegistry(tenantId: string) {
    try {
      return await withTenantContext(database, tenantId, { readOnly: true }, async tx =>
        tx
          .select({
            id: retentionRegistry.id,
            tenantId: retentionRegistry.tenantId,
            documentId: retentionRegistry.documentId,
            title: retentionRegistry.title,
            documentType: retentionRegistry.documentType,
            retentionDomain: retentionRegistry.retentionDomain,
            policyCode: retentionRegistry.policyCode,
            effectiveDate: retentionRegistry.effectiveDate,
            scheduledDeletionDate: retentionRegistry.scheduledDeletionDate,
            legalHoldOverride: retentionRegistry.legalHoldOverride,
            createdAt: retentionRegistry.createdAt,
            updatedAt: retentionRegistry.updatedAt,
          })
          .from(retentionRegistry)
          .where(eq(retentionRegistry.tenantId, tenantId))
          .orderBy(desc(retentionRegistry.updatedAt))
      );
    } catch (error) {
      console.error('Database retention registry query failed:', error);
      throw new Error('Failed to retrieve document retention registry.', {
        cause: error,
      });
    }
  }

  async function getUserRetentionRegistry(uid: string, tenantId?: string) {
    const resolvedTenant = tenantId || uid;
    return getTenantRetentionRegistry(resolvedTenant);
  }

  async function upsertRetentionRegistryRecord(
    uid: string,
    email: string,
    tenantId: string,
    input: RegistryRecordInput
  ) {
    try {
      const owner = await userRepo.getOrCreateUser(uid, email);

      return await database.transaction(async tx => {
        await tx.execute(
          sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
        );

        const existing = await tx
          .select()
          .from(retentionRegistry)
          .where(
            and(
              eq(retentionRegistry.tenantId, tenantId),
              eq(retentionRegistry.documentId, input.documentId)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          const updated = await tx
            .update(retentionRegistry)
            .set({
              title: input.title,
              documentType: input.documentType,
              retentionDomain: input.retentionDomain,
              policyCode: input.policyCode,
              effectiveDate: input.effectiveDate,
              scheduledDeletionDate: input.scheduledDeletionDate,
              legalHoldOverride: input.legalHoldOverride,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(retentionRegistry.id, existing[0].id),
                eq(retentionRegistry.tenantId, tenantId)
              )
            )
            .returning();
          return updated[0];
        }

        const inserted = await tx
          .insert(retentionRegistry)
          .values({
            userId: owner.id,
            tenantId,
            documentId: input.documentId,
            title: input.title,
            documentType: input.documentType,
            retentionDomain: input.retentionDomain,
            policyCode: input.policyCode,
            effectiveDate: input.effectiveDate,
            scheduledDeletionDate: input.scheduledDeletionDate,
            legalHoldOverride: input.legalHoldOverride,
          })
          .returning();

        return inserted[0];
      });
    } catch (error) {
      console.error('Database retention registry upsert failed:', error);
      throw new Error('Failed to save document retention record.', {
        cause: error,
      });
    }
  }

  return {
    getTenantRetentionRegistry,
    getUserRetentionRegistry,
    upsertRetentionRegistryRecord,
  };
}

const defaultRetentionRepo = createRetentionRepository(db);

export const getTenantRetentionRegistry = defaultRetentionRepo.getTenantRetentionRegistry;
export const getUserRetentionRegistry = defaultRetentionRepo.getUserRetentionRegistry;
export const upsertRetentionRegistryRecord = defaultRetentionRepo.upsertRetentionRegistryRecord;
