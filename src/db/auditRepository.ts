/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Append-Only Fiduciary Audit Repository (FND-04)
 * Persists SHA-256 chained audit records inside PostgreSQL transactions and
 * verifies full chain and payload integrity on read.
 */

import { asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { fiduciaryAuditLogs, users } from './schema.ts';
import { getOrCreateUser } from './users.ts';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
}

async function sha256Hex(message: string): Promise<string> {
  const bytes = new TextEncoder().encode(message);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeAuditBlockHash(params: {
  trustId: string;
  actorId: string;
  action: string;
  metadata: Record<string, unknown>;
  previousHash: string;
  createdAtIso: string;
}): Promise<string> {
  const canonicalPayload = canonicalize({
    trustId: params.trustId,
    actorId: params.actorId,
    action: params.action,
    metadata: params.metadata,
    previousHash: params.previousHash,
    createdAt: params.createdAtIso,
  });
  return sha256Hex(canonicalPayload);
}

type DbOrTx = Pick<typeof db, 'select' | 'insert'>;

export interface AppendAuditParams {
  userId: number;
  trustId: string;
  actorId: string;
  actorName: string;
  action: string;
  ipAddress: string;
  metadata: Record<string, unknown>;
}

export async function appendAuditRecordWithExecutor(
  executor: DbOrTx,
  params: AppendAuditParams
) {
  const latestRows = await executor
    .select()
    .from(fiduciaryAuditLogs)
    .where(eq(fiduciaryAuditLogs.userId, params.userId))
    .orderBy(desc(fiduciaryAuditLogs.sequenceNumber))
    .limit(1);

  const latest = latestRows[0];
  const previousHash = latest ? latest.currentHash : GENESIS_AUDIT_HASH;
  const sequenceNumber = latest ? latest.sequenceNumber + 1 : 1;
  const createdAtDate = new Date();
  const createdAtIso = createdAtDate.toISOString();
  const storedPayload = canonicalize({
    ...params.metadata,
    _eventTimestamp: createdAtIso,
  });
  const currentHash = await computeAuditBlockHash({
    trustId: params.trustId,
    actorId: params.actorId,
    action: params.action,
    metadata: JSON.parse(storedPayload) as Record<string, unknown>,
    previousHash,
    createdAtIso,
  });

  const inserted = await executor
    .insert(fiduciaryAuditLogs)
    .values({
      userId: params.userId,
      trustId: params.trustId,
      sequenceNumber,
      actorId: params.actorId,
      actorName: params.actorName,
      action: params.action,
      ipAddress: params.ipAddress,
      metadataJson: storedPayload,
      previousHash,
      currentHash,
      createdAt: createdAtDate,
    })
    .returning();

  return inserted[0];
}

export async function appendUserAuditLog(
  uid: string,
  email: string,
  params: Omit<AppendAuditParams, 'userId'>
) {
  try {
    const owner = await getOrCreateUser(uid, email);
    return await db.transaction(async tx =>
      appendAuditRecordWithExecutor(tx, {
        ...params,
        userId: owner.id,
      })
    );
  } catch (error) {
    console.error('Database audit log insert failed:', error);
    throw new Error('Failed to append audit record.', { cause: error });
  }
}

export async function listUserAuditLogs(uid: string) {
  try {
    return await db
      .select({
        id: fiduciaryAuditLogs.id,
        trustId: fiduciaryAuditLogs.trustId,
        sequenceNumber: fiduciaryAuditLogs.sequenceNumber,
        actorId: fiduciaryAuditLogs.actorId,
        actorName: fiduciaryAuditLogs.actorName,
        action: fiduciaryAuditLogs.action,
        ipAddress: fiduciaryAuditLogs.ipAddress,
        metadataJson: fiduciaryAuditLogs.metadataJson,
        previousHash: fiduciaryAuditLogs.previousHash,
        currentHash: fiduciaryAuditLogs.currentHash,
        createdAt: fiduciaryAuditLogs.createdAt,
      })
      .from(fiduciaryAuditLogs)
      .innerJoin(users, eq(fiduciaryAuditLogs.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(asc(fiduciaryAuditLogs.sequenceNumber));
  } catch (error) {
    console.error('Database audit log query failed:', error);
    throw new Error('Failed to retrieve audit logs.', { cause: error });
  }
}

export async function verifyUserAuditChain(uid: string): Promise<{
  isValid: boolean;
  checkedCount: number;
  brokenAtSequence?: number;
  reason?: string;
}> {
  const rows = await listUserAuditLogs(uid);
  let expectedPrevious = GENESIS_AUDIT_HASH;

  for (const row of rows) {
    if (row.previousHash !== expectedPrevious) {
      return {
        isValid: false,
        checkedCount: rows.length,
        brokenAtSequence: row.sequenceNumber,
        reason: 'Audit chain link mismatch detected.',
      };
    }

    let parsedMeta: Record<string, unknown> = {};
    try {
      parsedMeta = JSON.parse(row.metadataJson) as Record<string, unknown>;
    } catch {
      return {
        isValid: false,
        checkedCount: rows.length,
        brokenAtSequence: row.sequenceNumber,
        reason: 'Corrupted metadata payload in audit record.',
      };
    }

    const createdAtIso =
      typeof parsedMeta._eventTimestamp === 'string'
        ? parsedMeta._eventTimestamp
        : row.createdAt?.toISOString() || '';

    const recomputed = await computeAuditBlockHash({
      trustId: row.trustId,
      actorId: row.actorId,
      action: row.action,
      metadata: parsedMeta,
      previousHash: row.previousHash,
      createdAtIso,
    });

    if (recomputed !== row.currentHash) {
      return {
        isValid: false,
        checkedCount: rows.length,
        brokenAtSequence: row.sequenceNumber,
        reason: 'SHA-256 content digest mismatch detected.',
      };
    }

    expectedPrevious = row.currentHash;
  }

  return { isValid: true, checkedCount: rows.length };
}
