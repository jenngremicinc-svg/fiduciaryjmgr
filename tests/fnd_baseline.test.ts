/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-01..FND-06 Backend Reconstruction Baseline Test Suite
 * Run with: npx tsx --test tests/fnd_baseline.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  POSTGRESQL_LEDGER_DDL,
  validateJournalBalance
} from '../src/db/schema';
import {
  validateJournalEntry,
  validateAndPostLedgerTransaction,
  calculateUFIPASplit,
  toMinorUnits,
  fromMinorUnits
} from '../src/services/accountingEngine';
import {
  LedgerService,
  IdempotencyConflictError,
  AuthorizationError
} from '../src/services/ledgerService';
import { FiduciaryAuditLogger } from '../src/services/fiduciaryAuditLogger';
import { StripeWebhookController } from '../src/controllers/StripeWebhookController';
import { SigningWebhookService } from '../src/services/signingWebhookService';
import { rotateMasterEncryptionKey } from '../src/lambda/RotateEncryptionKeys';

test('FND-02: PostgreSQL DDL fixes malformed columns, enforces RESTRICT deletes, and defines RLS policies', () => {
  assert.equal(POSTGRESQL_LEDGER_DDL.includes('VARCHAR(3.  )'), false, 'Malformed VARCHAR(3.  ) must be removed');
  assert.match(POSTGRESQL_LEDGER_DDL, /currency\s+VARCHAR\(3\)\s+NOT NULL/i);
  assert.match(POSTGRESQL_LEDGER_DDL, /ON DELETE RESTRICT/i, 'Ledger lines must not cascade-delete financial history');
  assert.match(POSTGRESQL_LEDGER_DDL, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(POSTGRESQL_LEDGER_DDL, /CREATE POLICY\s+tenant_isolation_/i, 'Explicit RLS CREATE POLICY is required');
});

test('FND-05: Fixed-point decimal arithmetic avoids IEEE-754 floating point drift', () => {
  assert.equal(toMinorUnits(0.1) + toMinorUnits(0.2), toMinorUnits(0.3));
  assert.equal(fromMinorUnits(toMinorUnits(1234.5678)), 1234.5678);

  const balanced = validateJournalBalance([
    { debit: 0.1, credit: 0 },
    { debit: 0.2, credit: 0 },
    { debit: 0, credit: 0.3 }
  ]);
  assert.equal(balanced.isValid, true);
  assert.equal(balanced.totalDebit, 0.3);
  assert.equal(balanced.totalCredit, 0.3);

  const subCentMismatch = validateJournalBalance([
    { debit: 100.0001, credit: 0 },
    { debit: 0, credit: 100.0 }
  ]);
  assert.equal(subCentMismatch.isValid, false, '0.0001 imbalance must be rejected cleanly');

  const split = calculateUFIPASplit('EXPENSE_FIDUCIARY_FEE', 100.01);
  assert.equal(
    toMinorUnits(split.principalPortion) + toMinorUnits(split.incomePortion),
    toMinorUnits(100.01),
    'UFIPA split portions must sum exactly to grossAmount without penny loss'
  );
});

test('FND-05: validateAndPostLedgerTransaction rejects unbalanced and negative lines', () => {
  assert.throws(() =>
    validateJournalEntry({
      entryNumber: 'JE-BAD-1',
      lines: [
        { debit: 500, credit: 0 },
        { debit: 0, credit: 499.99 }
      ]
    })
  );

  assert.throws(() =>
    validateAndPostLedgerTransaction('JE-BAD-2', [
      { debit: -10, credit: 0 },
      { debit: 0, credit: -10 }
    ])
  );

  const ok = validateAndPostLedgerTransaction('JE-OK-1', [
    { debit: 1250.25, credit: 0 },
    { debit: 0, credit: 1250.25 }
  ]);
  assert.equal(ok.isValid, true);
  assert.equal(ok.totalDebit, 1250.25);
});

test('FND-03 & FND-06: LedgerService enforces authorization, idempotency conflict detection, and approval/reversal lifecycle', async () => {
  LedgerService.resetForTests();

  const tenantA = 'tenant-alpha';
  const tenantB = 'tenant-beta';
  const actor = { userId: 'usr-fiduciary-1', tenantId: tenantA, roles: ['FIDUCIARY_ADMIN'] as const };
  const readOnlyActor = { userId: 'usr-viewer-1', tenantId: tenantA, roles: ['AUDITOR_READONLY'] as const };

  // FND-03: Read-only actor cannot submit transactions
  await assert.rejects(
    () =>
      LedgerService.submitJournalEntry(
        {
          tenantId: tenantA,
          entryNumber: 'JE-2026-001',
          description: 'Unauthorized post attempt',
          currency: 'USD',
          actorId: readOnlyActor.userId,
          idempotencyKey: 'idem-unauth-1',
          lines: [
            { accountId: 'acc-cash', debit: 100, credit: 0 },
            { accountId: 'acc-income', debit: 0, credit: 100 }
          ]
        },
        readOnlyActor
      ),
    AuthorizationError
  );

  // FND-03: Cross-tenant submission must fail
  await assert.rejects(
    () =>
      LedgerService.submitJournalEntry(
        {
          tenantId: tenantB,
          entryNumber: 'JE-2026-002',
          description: 'Cross-tenant post attempt',
          currency: 'USD',
          actorId: actor.userId,
          idempotencyKey: 'idem-cross-1',
          lines: [
            { accountId: 'acc-cash', debit: 100, credit: 0 },
            { accountId: 'acc-income', debit: 0, credit: 100 }
          ]
        },
        actor
      ),
    AuthorizationError
  );

  // FND-06: Controlled transaction lifecycle (pending_approval -> posted -> reversed)
  const pending = await LedgerService.submitJournalEntry(
    {
      tenantId: tenantA,
      entryNumber: 'JE-2026-010',
      description: 'Quarterly dividend receipt',
      currency: 'USD',
      actorId: actor.userId,
      idempotencyKey: 'idem-div-010',
      lines: [
        { accountId: 'acc-cash', debit: 2500.5, credit: 0 },
        { accountId: 'acc-div', debit: 0, credit: 2500.5 }
      ]
    },
    actor
  );
  assert.equal(pending.status, 'pending_approval');

  // Idempotent replay with identical payload returns same record
  const replay = await LedgerService.submitJournalEntry(
    {
      tenantId: tenantA,
      entryNumber: 'JE-2026-010',
      description: 'Quarterly dividend receipt',
      currency: 'USD',
      actorId: actor.userId,
      idempotencyKey: 'idem-div-010',
      lines: [
        { accountId: 'acc-cash', debit: 2500.5, credit: 0 },
        { accountId: 'acc-div', debit: 0, credit: 2500.5 }
      ]
    },
    actor
  );
  assert.equal(replay.id, pending.id);

  // Idempotency key reused with different monetary payload MUST throw conflict
  await assert.rejects(
    () =>
      LedgerService.submitJournalEntry(
        {
          tenantId: tenantA,
          entryNumber: 'JE-2026-010',
          description: 'Tampered amount',
          currency: 'USD',
          actorId: actor.userId,
          idempotencyKey: 'idem-div-010',
          lines: [
            { accountId: 'acc-cash', debit: 9999.0, credit: 0 },
            { accountId: 'acc-div', debit: 0, credit: 9999.0 }
          ]
        },
        actor
      ),
    IdempotencyConflictError
  );

  // Approve & post
  const approver = { userId: 'usr-approver-2', tenantId: tenantA, roles: ['FIDUCIARY_APPROVER'] as const };
  const posted = await LedgerService.approveAndPostEntry(pending.id, approver);
  assert.equal(posted.status, 'posted');
  assert.match(posted.hash, /^[a-f0-9]{64}$/);

  // Reversal creates a compensating balanced entry and marks original reversed
  const reversal = await LedgerService.reversePostedEntry(
    posted.id,
    'Duplicate custodial feed entry',
    approver
  );
  assert.equal(reversal.originalEntry.status, 'reversed');
  assert.equal(reversal.reversingEntry.status, 'posted');
});

test('FND-04: FiduciaryAuditLogger verifies both chain linkage and SHA-256 content integrity', async () => {
  FiduciaryAuditLogger.resetForTests();

  await FiduciaryAuditLogger.recordLog({
    trustId: 'trust-test-01',
    actorId: 'usr-1',
    actorName: 'Test Trustee',
    action: 'TRUST_CREATED',
    metadata: { amount: 1000 }
  });

  await FiduciaryAuditLogger.recordLog({
    trustId: 'trust-test-01',
    actorId: 'usr-2',
    actorName: 'Test Counsel',
    action: 'ASSET_VERIFIED',
    metadata: { deed: 'DOC-1' }
  });

  const validCheck = await FiduciaryAuditLogger.verifyChainIntegrityAsync();
  assert.equal(validCheck.isValid, true);
  assert.equal(validCheck.checkedCount, 2);

  // Simulate silent payload tampering without changing hashes
  FiduciaryAuditLogger.unsafeTamperForTest(1, { deed: 'DOC-TAMPERED' });
  const tamperedCheck = await FiduciaryAuditLogger.verifyChainIntegrityAsync();
  assert.equal(tamperedCheck.isValid, false);
});

test('Security Hardening: Webhooks require configured secrets, verify HMAC-SHA256, and block replay attacks', async () => {
  StripeWebhookController.resetForTests();
  SigningWebhookService.resetForTests();

  const stripePayload = {
    id: 'evt_test_replay_1',
    type: 'checkout.session.completed' as const,
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: 'cs_test_1',
        metadata: { tenantType: 'B2C_CONSUMER', trustId: 'trust-1' }
      }
    }
  };

  // Must fail closed if no secret configured
  await assert.rejects(() =>
    StripeWebhookController.processVerifiedBillingEvent(stripePayload, 'invalid-sig')
  );

  // Configure runtime test secret (never hardcoded in controller)
  const runtimeSecret = 'test_runtime_ephemeral_' + crypto.randomUUID();
  StripeWebhookController.setRuntimeSecret(runtimeSecret);

  const rawBody = JSON.stringify(stripePayload);
  const validSig = await StripeWebhookController.computeHmacSignature(rawBody, runtimeSecret);

  // Invalid signature rejected
  await assert.rejects(() =>
    StripeWebhookController.processVerifiedBillingEvent(stripePayload, '0'.repeat(64))
  );

  // Timestamp outside allowed window (e.g. 10 minutes old) rejected
  const oldPayload = {
    ...stripePayload,
    id: 'evt_old_1',
    created: Math.floor(Date.now() / 1000) - 600
  };
  const oldRaw = JSON.stringify(oldPayload);
  const oldSig = await StripeWebhookController.computeHmacSignature(oldRaw, runtimeSecret);
  await assert.rejects(
    () => StripeWebhookController.processVerifiedBillingEvent(oldPayload, oldSig),
    /Stripe webhook event timestamp outside allowed replay window/
  );

  // Valid signature succeeds once
  const ok = await StripeWebhookController.processVerifiedBillingEvent(stripePayload, validSig);
  assert.equal(ok.success, true);

  // Replay with same event ID rejected
  await assert.rejects(() =>
    StripeWebhookController.processVerifiedBillingEvent(stripePayload, validSig)
  );

  // SigningWebhookService checks
  const esignSecret = 'test_esign_ephemeral_' + crypto.randomUUID();
  SigningWebhookService.setRuntimeSecret(esignSecret);
  const webhookPayload = {
    envelopeId: 'env-100',
    trustId: 'trust-1',
    event: 'envelope-signed' as const,
    timestamp: new Date().toISOString(),
    recipientEmail: 'signer@example.test',
    ipAddress: '198.51.100.10'
  };
  const esignSig = await SigningWebhookService.generateSignature(JSON.stringify(webhookPayload), esignSecret);
  assert.equal(await SigningWebhookService.verifyWebhook(webhookPayload, esignSig, esignSecret), true);
  assert.equal(await SigningWebhookService.verifyWebhook(webhookPayload, 'bad-sig', esignSecret), false);

  // RotateEncryptionKeys requires explicit vault input and contains zero hardcoded fallback keys
  await assert.rejects(() => rotateMasterEncryptionKey({} as any));
});
