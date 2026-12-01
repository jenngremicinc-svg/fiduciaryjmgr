/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Full-Stack Express Server with Firebase Auth Verification (checkRevoked=true),
 * Centralized Authorization Policy Engine, Separation-of-Duties Approval Service,
 * Cloud SQL Transactional Ledger & Audit Repositories, and Raw-Body Webhooks.
 */

import 'dotenv/config';
import express, { type Express } from 'express';
import path from 'path';
import { pathToFileURL } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  createRequireAuth,
  isValidFiduciaryRole,
  type AuthRequest,
  type TokenVerifier,
} from './src/middleware/auth.ts';
import { db as defaultDb } from './src/db/index.ts';
import { createUserRepository } from './src/db/users.ts';
import {
  assertValidTenantId,
  TenantAuthorizationError,
  TENANT_ID_PATTERN,
} from './src/db/tenantMembershipRepository.ts';
import {
  BootstrapError,
  createRolesRepository,
  RoleManagementError,
} from './src/db/rolesRepository.ts';
import { createRetentionRepository } from './src/db/retentionRepository.ts';
import {
  createLedgerRepository,
  LedgerConflictError,
  LedgerNotFoundError,
  LedgerValidationError,
  SeparationOfDutiesError,
  type LedgerDb,
} from './src/db/ledgerRepository.ts';
import { createAuditRepository } from './src/db/auditRepository.ts';
import { createAuthorizationService } from './src/services/authorizationService.ts';
import { createApprovalService } from './src/services/approvalService.ts';
import { createFxWorkflowService } from './src/services/fxWorkflowService.ts';
import { StripeWebhookController } from './src/controllers/StripeWebhookController.ts';
import {
  SigningWebhookService,
  type WebhookEventPayload,
} from './src/services/signingWebhookService.ts';

export interface CreateServerOptions {
  tokenVerifier?: TokenVerifier;
  includeVite?: boolean;
  db?: LedgerDb;
  adminBootstrapToken?: string;
}

class TenantRequestError extends Error {
  public readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'TenantRequestError';
  }
}

function resolveRequestedTenantId(req: AuthRequest): string {
  const rawHeader = req.header('x-tenant-id');
  const rawQuery = req.query.tenantId;
  const rawBody =
    req.body && typeof req.body === 'object' ? req.body.tenantId : undefined;

  // Reject explicitly provided empty or whitespace-only tenant parameters
  if (rawHeader !== undefined && (typeof rawHeader !== 'string' || rawHeader.trim().length === 0)) {
    throw new TenantRequestError('Missing or invalid tenant identifier.');
  }
  if (rawQuery !== undefined && (typeof rawQuery !== 'string' || rawQuery.trim().length === 0)) {
    throw new TenantRequestError('Missing or invalid tenant identifier.');
  }
  if (rawBody !== undefined && (typeof rawBody !== 'string' || rawBody.trim().length === 0)) {
    throw new TenantRequestError('Missing or invalid tenant identifier.');
  }

  const headerTenant = rawHeader?.trim();
  const queryTenant = typeof rawQuery === 'string' ? rawQuery.trim() : undefined;
  const bodyTenant = typeof rawBody === 'string' ? rawBody.trim() : undefined;

  const provided = [headerTenant, queryTenant, bodyTenant].filter(
    (v): v is string => Boolean(v && v.length > 0)
  );
  if (new Set(provided).size > 1) {
    throw new TenantRequestError('Conflicting tenantId values in request.');
  }

  if (provided.length > 0 && !TENANT_ID_PATTERN.test(provided[0])) {
    throw new TenantRequestError('Invalid tenant identifier format.');
  }

  const resolved = provided[0] || req.user?.uid || '';
  if (!resolved || !TENANT_ID_PATTERN.test(resolved)) {
    throw new TenantRequestError('Missing or invalid tenant identifier.');
  }
  return resolved;
}

export async function createServerApp(
  options: CreateServerOptions = {}
): Promise<Express> {
  const app = express();
  const database = options.db ?? defaultDb;
  const userRepo = createUserRepository(database);
  const rolesRepo = createRolesRepository(database);
  const retention = createRetentionRepository(database);
  const ledger = createLedgerRepository(database);
  const audit = createAuditRepository(database);
  const authorization = createAuthorizationService(database);
  const approval = createApprovalService(database);
  const fxWorkflow = createFxWorkflowService(database);
  const requireAuth = createRequireAuth(options.tokenVerifier);
  const includeVite = options.includeVite ?? true;

  // -------------------------------------------------------------------------
  // Webhook Endpoints (mounted BEFORE express.json to verify raw wire bytes)
  // -------------------------------------------------------------------------

  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req, res) => {
      const signatureHeader =
        req.header('stripe-signature') || req.header('x-stripe-signature') || '';
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: 'Raw JSON buffer is required.' });
      }
      const rawBody = req.body.toString('utf8');

      try {
        const result = await StripeWebhookController.processRawVerifiedBillingEvent(
          rawBody,
          signatureHeader
        );
        return res.status(200).json(result);
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Webhook rejected';
        if (msg.includes('Replay rejected')) {
          return res.status(409).json({ error: msg });
        }
        return res.status(401).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/webhooks/esign',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req, res) => {
      const signatureHeader = req.header('x-esign-signature') || '';
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: 'Raw JSON buffer is required.' });
      }
      const rawBody = req.body.toString('utf8');

      try {
        const payload = JSON.parse(rawBody) as WebhookEventPayload;
        const result = await SigningWebhookService.processSigningEvent(
          payload,
          async (executionDate) => {
            // Durable persistence of executed fiduciary instrument
            await retention.upsertRetentionRegistryRecord(
              'system-webhook-user',
              payload.recipientEmail,
              payload.trustId,
              {
                documentId: payload.envelopeId,
                title: `Executed Trust Instrument ${payload.envelopeId}`,
                documentType: 'TRUST_AGREEMENT',
                retentionDomain: 'FIDUCIARY_EXECUTION',
                policyCode: 'PERMANENT_RETENTION',
                effectiveDate: executionDate.slice(0, 10),
                scheduledDeletionDate: null,
                legalHoldOverride: true,
              }
            );
          },
          signatureHeader
        );
        return res.status(200).json(result);
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Webhook rejected';
        if (msg.includes('Replay rejected')) {
          return res.status(409).json({ error: msg });
        }
        return res.status(401).json({ error: msg });
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));

  // Non-leaky liveness probe
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // -------------------------------------------------------------------------
  // Identity, Server-Controlled Bootstrap & Tenant Membership RBAC (AUTH-01..12)
  // -------------------------------------------------------------------------

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const user = await userRepo.getOrCreateUser(uid, req.user?.email || '');
      if (user.status !== 'ACTIVE') {
        return res.status(403).json({ error: 'Forbidden: User account is suspended.' });
      }
      return res.json({
        user: {
          uid: user.uid,
          email: user.email,
          role: user.role,
          status: user.status,
        },
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to synchronize user';
      console.error('GET /api/me error:', error);
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/bootstrap-admin', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      const bootstrapToken =
        typeof req.body?.bootstrapToken === 'string' ? req.body.bootstrapToken : '';

      const result = await rolesRepo.bootstrapInitialTenantAdmin({
        uid,
        email: req.user?.email || '',
        tenantId,
        bootstrapToken,
        ipAddress: req.ip || '127.0.0.1',
        expectedTokenOverride: options.adminBootstrapToken,
      });

      return res.status(201).json(result);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof BootstrapError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to bootstrap admin';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/roles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'ROLE_ADMINISTER',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'POST /api/auth/roles',
        auditDecision: true,
      });

      const { targetUid, targetEmail, role, status, reason } = req.body ?? {};
      if (
        typeof targetUid !== 'string' ||
        typeof targetEmail !== 'string' ||
        !isValidFiduciaryRole(role) ||
        typeof reason !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid role assignment payload.' });
      }

      const normalizedStatus =
        status === 'REVOKED'
          ? 'REVOKED'
          : status === 'REMOVED'
            ? 'REMOVED'
            : 'ACTIVE';

      const result = await rolesRepo.grantOrUpdateTenantRole({
        actorUid: uid,
        actorEmail: req.user?.email || '',
        tenantId,
        targetUid,
        targetEmail,
        newRole: role,
        status: normalizedStatus,
        reason,
        ipAddress: req.ip || '127.0.0.1',
      });

      return res.status(200).json(result);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof RoleManagementError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to update tenant role';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/users/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'ROLE_ADMINISTER',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'POST /api/auth/users/status',
        auditDecision: true,
      });

      const { targetUid, status, reason } = req.body ?? {};
      if (
        typeof targetUid !== 'string' ||
        (status !== 'ACTIVE' && status !== 'SUSPENDED') ||
        typeof reason !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid user status update payload.' });
      }

      const updatedUser = await rolesRepo.updateUserSuspensionInTenant({
        actorUid: uid,
        actorEmail: req.user?.email || '',
        tenantId,
        targetUid,
        status,
        reason,
        ipAddress: req.ip || '127.0.0.1',
      });

      return res.status(200).json({ user: updatedUser });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof RoleManagementError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to update user account status';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/auth/roles/audit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'AUDIT_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/auth/roles/audit',
      });

      const events = await rolesRepo.listRoleAuditEvents(tenantId);
      return res.json({ events });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to fetch role audit events';
      return res.status(500).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // Authenticated Cloud SQL Retention Registry endpoints
  // -------------------------------------------------------------------------

  app.get('/api/retention-registry', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'RETENTION_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/retention-registry',
      });

      const records = await retention.getTenantRetentionRegistry(tenantId);
      return res.json({ records });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to load retention registry';
      console.error('GET /api/retention-registry error:', error);
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/retention-registry', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'RETENTION_WRITE',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'POST /api/retention-registry',
        auditDecision: true,
      });

      const {
        documentId,
        title,
        documentType,
        retentionDomain,
        policyCode,
        effectiveDate,
        scheduledDeletionDate,
        legalHoldOverride,
      } = req.body ?? {};

      if (
        typeof documentId !== 'string' ||
        typeof title !== 'string' ||
        typeof documentType !== 'string' ||
        typeof retentionDomain !== 'string' ||
        typeof policyCode !== 'string' ||
        typeof effectiveDate !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid retention registry payload.' });
      }

      const saved = await retention.upsertRetentionRegistryRecord(
        uid,
        req.user?.email || '',
        tenantId,
        {
          documentId: documentId.trim().slice(0, 128),
          title: title.trim().slice(0, 200),
          documentType: documentType.trim().slice(0, 48),
          retentionDomain: retentionDomain.trim().slice(0, 48),
          policyCode: policyCode.trim().slice(0, 32),
          effectiveDate: effectiveDate.trim().slice(0, 10),
          scheduledDeletionDate:
            scheduledDeletionDate === null
              ? null
              : String(scheduledDeletionDate || '').slice(0, 10),
          legalHoldOverride: Boolean(legalHoldOverride),
        }
      );

      return res.status(201).json({ record: saved });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to save retention record';
      console.error('POST /api/retention-registry error:', error);
      return res.status(500).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // Authenticated PostgreSQL Ledger & Audit Routes (P0-A1 & P0-A2)
  // -------------------------------------------------------------------------

  app.get('/api/ledger/accounts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_ACCOUNT_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/ledger/accounts',
      });

      const accounts = await ledger.listLedgerAccountsInDb(tenantId);
      return res.json({ accounts });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to load ledger accounts';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/ledger/accounts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_ACCOUNT_WRITE',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'POST /api/ledger/accounts',
        auditDecision: true,
      });

      const { accountNumber, name, type, currency, isControlAccount, status } = req.body ?? {};
      if (
        typeof accountNumber !== 'string' ||
        typeof name !== 'string' ||
        typeof type !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid ledger account payload.' });
      }

      const account = await ledger.createLedgerAccountInDb(
        uid,
        req.user?.email || '',
        tenantId,
        {
          accountNumber,
          name,
          type: type as 'asset' | 'liability' | 'equity' | 'revenue' | 'expense',
          currency: typeof currency === 'string' ? currency : 'USD',
          isControlAccount: Boolean(isControlAccount),
          status: status === 'frozen' ? 'frozen' : 'active',
        },
        req.ip || '127.0.0.1'
      );

      return res.status(201).json({ account });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof LedgerConflictError) {
        return res.status(409).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to create ledger account';
      return res.status(500).json({ error: message });
    }
  });

  app.patch('/api/ledger/accounts/:accountNumber/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_ACCOUNT_WRITE',
        ipAddress: req.ip || '127.0.0.1',
        resource: `PATCH /api/ledger/accounts/${req.params.accountNumber}/status`,
        auditDecision: true,
      });

      const { status, reason } = req.body ?? {};
      if ((status !== 'active' && status !== 'frozen') || typeof reason !== 'string') {
        return res.status(400).json({ error: 'Invalid account status update payload.' });
      }

      const account = await ledger.updateLedgerAccountStatusInDb(
        uid,
        req.user?.email || '',
        tenantId,
        req.params.accountNumber,
        status,
        reason,
        req.ip || '127.0.0.1'
      );

      return res.status(200).json({ account });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      if (error instanceof LedgerValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof LedgerConflictError) {
        return res.status(409).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to update ledger account status';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/ledger/entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_ENTRY_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/ledger/entries',
      });

      const entries = await ledger.listTenantLedgerEntries(tenantId);
      return res.json({ entries });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to fetch ledger entries';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/ledger/entries/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_ENTRY_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: `GET /api/ledger/entries/${req.params.id}`,
      });

      const entryId = Number(req.params.id);
      if (!Number.isInteger(entryId) || entryId <= 0) {
        return res.status(400).json({ error: 'Invalid journal entry ID.' });
      }

      const detail = await ledger.getLedgerEntryWithLinesInDb(tenantId, entryId);
      return res.json(detail);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to load journal entry';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/ledger/entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_ENTRY_SUBMIT',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'POST /api/ledger/entries',
        auditDecision: true,
      });

      const { entryNumber, description, currency, idempotencyKey, lines } = req.body ?? {};
      if (
        typeof entryNumber !== 'string' ||
        typeof description !== 'string' ||
        typeof idempotencyKey !== 'string' ||
        !Array.isArray(lines)
      ) {
        return res.status(400).json({ error: 'Invalid journal entry submission payload.' });
      }

      const parsedInputLines = lines.map((l: Record<string, unknown>) => {
        const rawDebit = l?.debit;
        const rawCredit = l?.credit;
        if (
          (rawDebit !== undefined && typeof rawDebit !== 'string' && typeof rawDebit !== 'number') ||
          (rawCredit !== undefined && typeof rawCredit !== 'string' && typeof rawCredit !== 'number')
        ) {
          throw new LedgerValidationError(
            'Journal line debit and credit must be decimal strings or finite numbers.'
          );
        }
        if (l?.currency !== undefined && typeof l.currency !== 'string') {
          throw new LedgerValidationError('Journal line currency must be a string.');
        }
        return {
          accountNumber:
            typeof l?.accountNumber === 'string'
              ? l.accountNumber
              : String(l?.accountNumber || ''),
          debit: rawDebit ?? '0',
          credit: rawCredit ?? '0',
          currency: typeof l?.currency === 'string' ? l.currency : undefined,
        };
      });

      const result = await ledger.submitLedgerEntryInDb(
        uid,
        req.user?.email || '',
        tenantId,
        {
          entryNumber,
          description,
          currency: typeof currency === 'string' ? currency : 'USD',
          idempotencyKey,
          lines: parsedInputLines,
        },
        req.ip || '127.0.0.1'
      );

      return res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof LedgerConflictError) {
        return res.status(409).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to submit ledger entry';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/ledger/entries/:id/approve', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);

      const entryId = Number(req.params.id);
      if (!Number.isInteger(entryId) || entryId <= 0) {
        return res.status(400).json({ error: 'Invalid journal entry ID.' });
      }

      const posted = await approval.approveEntry({
        uid,
        email: req.user?.email || '',
        tenantId,
        entryId,
        ipAddress: req.ip || '127.0.0.1',
      });
      return res.json({ entry: posted });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (
        error instanceof TenantAuthorizationError ||
        error instanceof SeparationOfDutiesError
      ) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      if (error instanceof LedgerConflictError) {
        return res.status(409).json({ error: error.message });
      }
      if (error instanceof LedgerValidationError) {
        return res.status(400).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to approve ledger entry';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/ledger/entries/:id/reverse', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);

      const entryId = Number(req.params.id);
      if (!Number.isInteger(entryId) || entryId <= 0) {
        return res.status(400).json({ error: 'Invalid journal entry ID.' });
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      const rawHeaderKey = req.header('idempotency-key');
      const rawBodyKey = req.body?.idempotencyKey;
      if (rawBodyKey !== undefined && typeof rawBodyKey !== 'string') {
        return res.status(400).json({ error: 'Invalid reversal idempotencyKey.' });
      }
      if (rawHeaderKey && rawBodyKey && rawHeaderKey.trim() !== rawBodyKey.trim()) {
        return res
          .status(400)
          .json({ error: 'Conflicting idempotencyKey values in header and body.' });
      }
      const idempotencyKey =
        typeof rawBodyKey === 'string'
          ? rawBodyKey
          : typeof rawHeaderKey === 'string'
            ? rawHeaderKey
            : undefined;

      const result = await approval.reverseEntry({
        uid,
        email: req.user?.email || '',
        tenantId,
        entryId,
        reason,
        ipAddress: req.ip || '127.0.0.1',
        idempotencyKey,
      });
      return res.json(result);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (
        error instanceof TenantAuthorizationError ||
        error instanceof SeparationOfDutiesError
      ) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      if (error instanceof LedgerConflictError) {
        return res.status(409).json({ error: error.message });
      }
      if (error instanceof LedgerValidationError) {
        return res.status(400).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to reverse ledger entry';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/ledger/fx-settlement', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);

      const {
        idempotencyKey,
        authorizationRef,
        description,
        sourceCurrency,
        targetCurrency,
        sourceAmount,
        fxRate,
        sourceDebitAccount,
        fxClearingSourceAccount,
        fxClearingTargetAccount,
        targetCreditAccount,
      } = req.body ?? {};

      if (
        typeof idempotencyKey !== 'string' ||
        typeof authorizationRef !== 'string' ||
        typeof description !== 'string' ||
        typeof sourceCurrency !== 'string' ||
        typeof targetCurrency !== 'string' ||
        (typeof sourceAmount !== 'string' && typeof sourceAmount !== 'number') ||
        typeof fxRate !== 'string' ||
        typeof sourceDebitAccount !== 'string' ||
        typeof fxClearingSourceAccount !== 'string' ||
        typeof fxClearingTargetAccount !== 'string' ||
        typeof targetCreditAccount !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid FX settlement payload.' });
      }

      const result = await fxWorkflow.executeFxSettlement({
        uid,
        email: req.user?.email || '',
        tenantId,
        ipAddress: req.ip || '127.0.0.1',
        idempotencyKey,
        authorizationRef,
        description,
        sourceCurrency,
        targetCurrency,
        sourceAmount,
        fxRate,
        sourceDebitAccount,
        fxClearingSourceAccount,
        fxClearingTargetAccount,
        targetCreditAccount,
      });

      return res.status(201).json(result);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof LedgerValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof LedgerConflictError) {
        return res.status(409).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to execute FX settlement';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/audit/logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'AUDIT_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/audit/logs',
      });

      const logs = await audit.listTenantAuditLogs(tenantId);
      return res.json({ logs });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message = error instanceof Error ? error.message : 'Failed to fetch audit logs';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/audit/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'AUDIT_READ',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/audit/verify',
      });

      const verification = await audit.verifyTenantAuditChain(tenantId);
      return res.json(verification);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message = error instanceof Error ? error.message : 'Failed to verify audit chain';
      return res.status(500).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // Tenant-Scoped Data Export Routes (TEN-12)
  // -------------------------------------------------------------------------

  app.get('/api/ledger/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'LEDGER_EXPORT',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/ledger/export',
        auditDecision: true,
      });

      const exportData = await ledger.exportTenantLedger(tenantId);
      return res.json(exportData);
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to export tenant ledger';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/documents/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authorization.authorizeOperation({
        uid,
        email: req.user?.email || '',
        tenantId,
        permission: 'DOCUMENT_EXPORT',
        ipAddress: req.ip || '127.0.0.1',
        resource: 'GET /api/documents/export',
        auditDecision: true,
      });

      const documents = await retention.getTenantRetentionRegistry(tenantId);
      return res.json({
        tenantId,
        exportedAt: new Date().toISOString(),
        documentCount: documents.length,
        documents,
      });
    } catch (error: unknown) {
      if (error instanceof TenantRequestError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof TenantAuthorizationError) {
        return res.status(403).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Failed to export tenant documents';
      return res.status(500).json({ error: message });
    }
  });

  if (includeVite) {
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const port = 3000;
  void createServerApp({ includeVite: true }).then(app => {
    app.listen(port, '0.0.0.0', () => {
      console.log(`Server listening on http://0.0.0.0:${port}`);
    });
  });
}
