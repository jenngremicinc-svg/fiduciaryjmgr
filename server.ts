/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Full-Stack Express Server with Firebase Auth Verification, Server-Controlled
 * Tenant Membership RBAC, Cloud SQL Transactional Ledger & Audit Repositories,
 * Raw-Body Webhook Verification, and Vite Dev/Prod Asset Serving.
 */

import 'dotenv/config';
import express, { type Express } from 'express';
import path from 'path';
import { pathToFileURL } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  createRequireAuth,
  isValidFiduciaryRole,
  isVerifiedAdminClaim,
  type AuthRequest,
  type TokenVerifier,
} from './src/middleware/auth.ts';
import { db as defaultDb } from './src/db/index.ts';
import {
  assertValidTenantId,
  BootstrapError,
  createAuthorityRepository,
  RoleManagementError,
  TenantAuthorizationError,
} from './src/db/users.ts';
import { createRetentionRepository } from './src/db/retentionRepository.ts';
import {
  createLedgerRepository,
  LedgerConflictError,
  LedgerNotFoundError,
  LedgerValidationError,
  type LedgerDb,
} from './src/db/ledgerRepository.ts';
import { createAuditRepository } from './src/db/auditRepository.ts';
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
  const headerTenant = req.header('x-tenant-id')?.trim();
  const queryTenant =
    typeof req.query.tenantId === 'string' ? req.query.tenantId.trim() : undefined;
  const bodyTenant =
    req.body && typeof req.body === 'object' && typeof req.body.tenantId === 'string'
      ? req.body.tenantId.trim()
      : undefined;

  const provided = [headerTenant, queryTenant, bodyTenant].filter(
    (v): v is string => Boolean(v && v.length > 0)
  );
  if (new Set(provided).size > 1) {
    throw new TenantRequestError('Conflicting tenantId values in request.');
  }

  const resolved = provided[0] || req.user?.uid || '';
  return assertValidTenantId(resolved);
}

export async function createServerApp(
  options: CreateServerOptions = {}
): Promise<Express> {
  const app = express();
  const database = options.db ?? defaultDb;
  const authority = createAuthorityRepository(database);
  const retention = createRetentionRepository(database);
  const ledger = createLedgerRepository(database);
  const audit = createAuditRepository(database);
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
        const valid = await SigningWebhookService.verifyRawWebhook(
          rawBody,
          signatureHeader
        );
        if (!valid) {
          return res.status(401).json({ error: 'Invalid e-signature HMAC signature.' });
        }
        const payload = JSON.parse(rawBody) as WebhookEventPayload;
        const result = await SigningWebhookService.processSigningEvent(
          payload,
          () => {},
          await SigningWebhookService.generateSignature(JSON.stringify(payload))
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
  // Identity, Server-Controlled Bootstrap & Tenant Membership RBAC (P0-02/P0-03)
  // -------------------------------------------------------------------------

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const user = await authority.getOrCreateUser(uid, req.user?.email || '');
      return res.json({
        user: {
          uid: user.uid,
          email: user.email,
          role: user.role,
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

      const result = await authority.bootstrapInitialTenantAdmin({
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
      const { targetUid, targetEmail, role, status, reason } = req.body ?? {};

      if (
        typeof targetUid !== 'string' ||
        typeof targetEmail !== 'string' ||
        !isValidFiduciaryRole(role) ||
        typeof reason !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid role assignment payload.' });
      }

      const result = await authority.grantOrUpdateTenantRole({
        actorUid: uid,
        actorEmail: req.user?.email || '',
        actorClaimedAdmin: isVerifiedAdminClaim(req.user),
        tenantId,
        targetUid,
        targetEmail,
        newRole: role,
        status: status === 'REVOKED' ? 'REVOKED' : 'ACTIVE',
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

  app.get('/api/auth/roles/audit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: ['AUDITOR_READONLY', 'FIDUCIARY_ADMIN'],
        claimedAdmin: isVerifiedAdminClaim(req.user),
      });

      const events = await authority.listRoleAuditEvents(tenantId);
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: [
          'AUDITOR_READONLY',
          'FIDUCIARY_OPERATOR',
          'FIDUCIARY_APPROVER',
          'FIDUCIARY_ADMIN',
        ],
        claimedAdmin: isVerifiedAdminClaim(req.user),
      });

      const records = await retention.getUserRetentionRegistry(uid);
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: ['FIDUCIARY_OPERATOR', 'FIDUCIARY_ADMIN'],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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

      const saved = await retention.upsertRetentionRegistryRecord(uid, req.user?.email || '', {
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
      });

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
  // Authenticated PostgreSQL Ledger & Audit Routes (P0-01, P0-03, P0-04, P0-05)
  // -------------------------------------------------------------------------

  app.get('/api/ledger/accounts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: [
          'AUDITOR_READONLY',
          'FIDUCIARY_OPERATOR',
          'FIDUCIARY_APPROVER',
          'FIDUCIARY_ADMIN',
        ],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: ['FIDUCIARY_OPERATOR', 'FIDUCIARY_ADMIN'],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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

  app.get('/api/ledger/entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: [
          'AUDITOR_READONLY',
          'FIDUCIARY_OPERATOR',
          'FIDUCIARY_APPROVER',
          'FIDUCIARY_ADMIN',
        ],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: [
          'AUDITOR_READONLY',
          'FIDUCIARY_OPERATOR',
          'FIDUCIARY_APPROVER',
          'FIDUCIARY_ADMIN',
        ],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: ['FIDUCIARY_OPERATOR', 'FIDUCIARY_ADMIN'],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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

      const result = await ledger.submitLedgerEntryInDb(
        uid,
        req.user?.email || '',
        tenantId,
        {
          entryNumber,
          description,
          currency: typeof currency === 'string' ? currency : 'USD',
          idempotencyKey,
          lines: lines.map((l: Record<string, unknown>) => ({
            accountNumber: String(l?.accountNumber || ''),
            debit: Number(l?.debit ?? 0),
            credit: Number(l?.credit ?? 0),
          })),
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: ['FIDUCIARY_APPROVER', 'FIDUCIARY_ADMIN'],
        claimedAdmin: isVerifiedAdminClaim(req.user),
      });

      const entryId = Number(req.params.id);
      if (!Number.isInteger(entryId) || entryId <= 0) {
        return res.status(400).json({ error: 'Invalid journal entry ID.' });
      }

      const posted = await ledger.approveAndPostLedgerEntryInDb(
        uid,
        req.user?.email || '',
        tenantId,
        entryId,
        req.ip || '127.0.0.1'
      );
      return res.json({ entry: posted });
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: ['FIDUCIARY_APPROVER', 'FIDUCIARY_ADMIN'],
        claimedAdmin: isVerifiedAdminClaim(req.user),
      });

      const entryId = Number(req.params.id);
      if (!Number.isInteger(entryId) || entryId <= 0) {
        return res.status(400).json({ error: 'Invalid journal entry ID.' });
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      const result = await ledger.reverseLedgerEntryInDb(
        uid,
        req.user?.email || '',
        tenantId,
        entryId,
        reason,
        req.ip || '127.0.0.1'
      );
      return res.json(result);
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

  app.get('/api/audit/logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const tenantId = resolveRequestedTenantId(req);
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: [
          'AUDITOR_READONLY',
          'FIDUCIARY_OPERATOR',
          'FIDUCIARY_APPROVER',
          'FIDUCIARY_ADMIN',
        ],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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
      await authority.authorizeTenantActor({
        uid,
        email: req.user?.email || '',
        tenantId,
        allowedRoles: [
          'AUDITOR_READONLY',
          'FIDUCIARY_OPERATOR',
          'FIDUCIARY_APPROVER',
          'FIDUCIARY_ADMIN',
        ],
        claimedAdmin: isVerifiedAdminClaim(req.user),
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
