/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cloud SQL Append-Only Fiduciary Audit Repository (FND-04 / P0-05)
 * Persists SHA-256 chained audit records inside serialized PostgreSQL transactions
 * (pg_advisory_xact_lock per trust/tenant) and verifies full sequence continuity
 * and payload integrity on read. No update or delete mutations are exposed.
 */

import { asc, desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from './index.ts';
import * as schema from './schema.ts';
import { fiduciaryAuditLogs } from './schema.ts';
import {
  AuditPersistenceError,
  readCurrentTenantContext,
  withTenantContext,
} from './tenantContext.ts';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export type AuditDb = PgDatabase<PgQueryResultHKT, typeof schema>;
export type AuditExecutor = Pick<AuditDb, 'select' | 'insert' | 'execute'>;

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
  executor: AuditExecutor,
  params: AppendAuditParams
) {
  if (!params.trustId || params.trustId.trim().length === 0) {
    throw new Error('Audit append requires a non-empty trustId/tenantId.');
  }

  const boundTenant = await readCurrentTenantContext(executor);
  if (boundTenant !== params.trustId) {
    throw new AuditPersistenceError(
      `Audit append refused: active tenant RLS context (${String(boundTenant)}) does not match trustId (${params.trustId}).`
    );
  }

  // Serialize concurrent appends for the same trust/tenant so sequence numbers
  // and SHA-256 hash links never race or fork across concurrent transactions.
  const lockKey = `audit:${params.trustId}`;
  await executor.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

  const latestRows = await executor
    .select()
    .from(fiduciaryAuditLogs)
    .where(eq(fiduciaryAuditLogs.trustId, params.trustId))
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

export function createAuditRepository(database: AuditDb = db) {
  async function appendTenantAuditLog(params: AppendAuditParams) {
    try {
      return await withTenantContext(
        database,
        params.trustId,
        { allowArbitraryTrustId: true },
        async tx => appendAuditRecordWithExecutor(tx, params)
      );
    } catch (error) {
      if (error instanceof AuditPersistenceError) {
        throw error;
      }
      console.error('Database audit log insert failed:', error);
      throw new AuditPersistenceError('Failed to append audit record.', { cause: error });
    }
  }

  async function listTenantAuditLogs(tenantId: string) {
    try {
      return await withTenantContext(
        database,
        tenantId,
        { readOnly: true, allowArbitraryTrustId: true },
        async tx =>
          tx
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
            .where(eq(fiduciaryAuditLogs.trustId, tenantId))
            .orderBy(asc(fiduciaryAuditLogs.sequenceNumber))
      );
    } catch (error) {
      console.error('Database audit log query failed:', error);
      throw new Error('Failed to retrieve audit logs.', { cause: error });
    }
  }

  async function verifyTenantAuditChain(tenantId: string): Promise<{
    isValid: boolean;
    checkedCount: number;
    brokenAtSequence?: number;
    reason?: string;
  }> {
    const rows = await listTenantAuditLogs(tenantId);
    let expectedPrevious = GENESIS_AUDIT_HASH;
    let expectedSequence = 1;

    for (const row of rows) {
      if (row.sequenceNumber !== expectedSequence) {
        return {
          isValid: false,
          checkedCount: rows.length,
          brokenAtSequence: expectedSequence,
          reason: `Audit sequence gap or deletion detected (expected sequence ${expectedSequence}, found ${row.sequenceNumber}).`,
        };
      }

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
      expectedSequence += 1;
    }

    return { isValid: true, checkedCount: rows.length };
  }

  return {
    appendTenantAuditLog,
    listTenantAuditLogs,
    verifyTenantAuditChain,
  };
}

const defaultAuditRepo = createAuditRepository(db);

export const appendTenantAuditLog = defaultAuditRepo.appendTenantAuditLog;
export const listTenantAuditLogs = defaultAuditRepo.listTenantAuditLogs;
export const verifyTenantAuditChain = defaultAuditRepo.verifyTenantAuditChain;
