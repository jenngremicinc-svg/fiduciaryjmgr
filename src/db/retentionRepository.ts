/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Retention Registry Repository (Drizzle ORM)
 */

import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { retentionRegistry, users } from './schema.ts';
import { getOrCreateUser } from './users.ts';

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

export async function getUserRetentionRegistry(uid: string) {
  try {
    return await db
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

export async function upsertRetentionRegistryRecord(
  uid: string,
  email: string,
  input: RegistryRecordInput
) {
  try {
    const owner = await getOrCreateUser(uid, email);

    const existing = await db
      .select()
      .from(retentionRegistry)
      .where(
        and(
          eq(retentionRegistry.userId, owner.id),
          eq(retentionRegistry.documentId, input.documentId)
        )
      );

    if (existing.length > 0) {
      const updated = await db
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

    const inserted = await db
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
