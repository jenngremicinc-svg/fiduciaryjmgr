/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Retention Registry Repository (Drizzle ORM)
 */

import { and, desc, eq } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { retentionRegistry, users } from './schema.ts';
import { createAuthorityRepository } from './users.ts';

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
  const authority = createAuthorityRepository(database);

  async function getUserRetentionRegistry(uid: string) {
    try {
      return await database
        .select({
          id: retentionRegistry.id,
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
        .innerJoin(users, eq(retentionRegistry.userId, users.id))
        .where(eq(users.uid, uid))
        .orderBy(desc(retentionRegistry.updatedAt));
    } catch (error) {
      console.error('Database retention registry query failed:', error);
      throw new Error('Failed to retrieve document retention registry.', {
        cause: error,
      });
    }
  }

  async function upsertRetentionRegistryRecord(
    uid: string,
    email: string,
    input: RegistryRecordInput
  ) {
    try {
      const owner = await authority.getOrCreateUser(uid, email);

      const existing = await database
        .select()
        .from(retentionRegistry)
        .where(
          and(
            eq(retentionRegistry.userId, owner.id),
            eq(retentionRegistry.documentId, input.documentId)
          )
        );

      if (existing.length > 0) {
        const updated = await database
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
          .where(eq(retentionRegistry.id, existing[0].id))
          .returning();
        return updated[0];
      }

      const inserted = await database
        .insert(retentionRegistry)
        .values({
          userId: owner.id,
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
    } catch (error) {
      console.error('Database retention registry upsert failed:', error);
      throw new Error('Failed to save document retention record.', {
        cause: error,
      });
    }
  }

  return {
    getUserRetentionRegistry,
    upsertRetentionRegistryRecord,
  };
}

const defaultRetentionRepo = createRetentionRepository(db);

export const getUserRetentionRegistry = defaultRetentionRepo.getUserRetentionRegistry;
export const upsertRetentionRegistryRecord = defaultRetentionRepo.upsertRetentionRegistryRecord;
