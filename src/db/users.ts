/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PostgreSQL Identity Synchronization Repository (AUTH-04, AUTH-07, AUTH-08, AUTH-12)
 *
 * Strictly separates verified identity (`users`) from tenant financial authority (`tenant_memberships`).
 * New user records always default to least-privilege `AUDITOR_READONLY` and `ACTIVE` status.
 * Email addresses, display names, and request payloads can never grant or elevate privileges.
 */

import { eq } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { users } from './schema.ts';

export type ServerFiduciaryRole =
  | 'FIDUCIARY_ADMIN'
  | 'FIDUCIARY_OPERATOR'
  | 'FIDUCIARY_APPROVER'
  | 'AUDITOR_READONLY';

export type UserAccountStatus = 'ACTIVE' | 'SUSPENDED';

export type IdentityDb = PgDatabase<PgQueryResultHKT, typeof schema>;
export type IdentityTx = Pick<IdentityDb, 'select' | 'insert' | 'update' | 'execute'>;

export class UserSuspendedError extends Error {
  public readonly statusCode = 403;
  constructor(message = 'Forbidden: User account is suspended.') {
    super(message);
    this.name = 'UserSuspendedError';
  }
}

export async function upsertUserWithExecutor(
  executor: IdentityTx,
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
      status: 'ACTIVE',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: safeEmail },
    })
    .returning();

  return inserted[0];
}

export function createUserRepository(database: IdentityDb = db) {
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

  async function setUserAccountStatus(uid: string, status: UserAccountStatus) {
    if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
      throw new Error(`Invalid user account status: ${String(status)}`);
    }
    const updated = await database
      .update(users)
      .set({ status })
      .where(eq(users.uid, uid))
      .returning();
    return updated[0] ?? null;
  }

  return {
    getOrCreateUser,
    getUserByUid,
    setUserAccountStatus,
  };
}

const defaultUserRepo = createUserRepository(db);

export const getOrCreateUser = defaultUserRepo.getOrCreateUser;
export const getUserByUid = defaultUserRepo.getUserByUid;
export const setUserAccountStatus = defaultUserRepo.setUserAccountStatus;
