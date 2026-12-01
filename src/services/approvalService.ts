/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Fiduciary Approval & Separation-of-Duties Service (AUTH-09)
 * Enforces approver permission, workflow state transitions, and strict
 * separation of duties (submitter cannot self-approve their own journal entry).
 */

import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { createLedgerRepository } from '../db/ledgerRepository.ts';
import { createAuthorizationService } from './authorizationService.ts';

export type ApprovalDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export function createApprovalService(database: ApprovalDb = db) {
  const authorization = createAuthorizationService(database);
  const ledger = createLedgerRepository(database);

  async function approveEntry(params: {
    uid: string;
    email: string;
    tenantId: string;
    entryId: number;
    ipAddress: string;
  }) {
    await authorization.authorizeOperation({
      uid: params.uid,
      email: params.email,
      tenantId: params.tenantId,
      permission: 'LEDGER_ENTRY_APPROVE',
      ipAddress: params.ipAddress,
      resource: `POST /api/ledger/entries/${params.entryId}/approve`,
      auditDecision: true,
    });

    return ledger.approveAndPostLedgerEntryInDb(
      params.uid,
      params.email,
      params.tenantId,
      params.entryId,
      params.ipAddress
    );
  }

  async function reverseEntry(params: {
    uid: string;
    email: string;
    tenantId: string;
    entryId: number;
    reason: string;
    ipAddress: string;
    idempotencyKey?: string;
  }) {
    await authorization.authorizeOperation({
      uid: params.uid,
      email: params.email,
      tenantId: params.tenantId,
      permission: 'LEDGER_ENTRY_REVERSE',
      ipAddress: params.ipAddress,
      resource: `POST /api/ledger/entries/${params.entryId}/reverse`,
      auditDecision: true,
    });

    return ledger.reverseLedgerEntryInDb(
      params.uid,
      params.email,
      params.tenantId,
      params.entryId,
      params.reason,
      params.ipAddress,
      params.idempotencyKey
    );
  }

  return {
    approveEntry,
    reverseEntry,
  };
}

const defaultApprovalService = createApprovalService(db);

export const approveEntry = defaultApprovalService.approveEntry;
export const reverseEntry = defaultApprovalService.reverseEntry;
