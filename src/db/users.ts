/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PostgreSQL User Synchronization & Server-Side Role Resolution
 */

import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type ServerFiduciaryRole =
  | 'FIDUCIARY_ADMIN'
  | 'FIDUCIARY_OPERATOR'
  | 'FIDUCIARY_APPROVER'
  | 'AUDITOR_READONLY';

const INITIAL_ADMIN_EMAIL = 'jenngremicinc@gmail.com';

export function resolveDefaultRoleForEmail(email: string): ServerFiduciaryRole {
  return email.trim().toLowerCase() === INITIAL_ADMIN_EMAIL
    ? 'FIDUCIARY_ADMIN'
    : 'FIDUCIARY_OPERATOR';
}

export async function getOrCreateUser(uid: string, email: string) {
  const safeEmail = (email || '').trim().toLowerCase();
  const defaultRole = resolveDefaultRoleForEmail(safeEmail);

  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid));
    if (existing.length > 0) {
      if (existing[0].email !== safeEmail && safeEmail) {
        const updated = await db
          .update(users)
          .set({ email: safeEmail })
          .where(eq(users.id, existing[0].id))
          .returning();
        return updated[0];
      }
      return existing[0];
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email: safeEmail,
        role: defaultRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: safeEmail,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user record. Please try again later.', {
      cause: error,
    });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('Failed to fetch user profile. Please try again later.', {
      cause: error,
    });
  }
}
