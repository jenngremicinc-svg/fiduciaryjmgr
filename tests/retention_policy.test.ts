import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RetentionPolicyEngine,
  LegalHoldDescriptor
} from '../src/services/RetentionPolicyEngine';
import { POSTGRESQL_LEDGER_DDL } from '../src/db/schema';

test('RetentionPolicyEngine computes scheduled_deletion_date across document classes and handles leap years', () => {
  // Permanent records return null scheduled_deletion_date
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('TRUST_INSTRUMENT', '2026-01-15'),
    null
  );
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('AUDIT_TRAIL', '2026-01-15'),
    null
  );

  // Statutory finite windows
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('TAX_RECORD', '2018-04-15'),
    '2025-04-15'
  );
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('LEDGER_JOURNAL', '2026-09-30'),
    '2033-09-30'
  );
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('EVIDENCE_VAULT', '2021-10-12'),
    '2026-10-12'
  );
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('BENEFICIARY_NOTICE', '2025-11-01'),
    '2026-11-01'
  );
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('DRAFT_INSTRUMENT', '2024-06-01'),
    '2024-08-30'
  );

  // Feb 29 leap year clamping (+7 years from 2024-02-29 -> 2031-02-28)
  assert.equal(
    RetentionPolicyEngine.calculateScheduledDeletionDate('TAX_RECORD', '2024-02-29'),
    '2031-02-28'
  );
});

test('PostgreSQL schema DDL defines retention.document_registry with scheduled_deletion_date and RLS', () => {
  assert.match(POSTGRESQL_LEDGER_DDL, /CREATE SCHEMA IF NOT EXISTS retention;/);
  assert.match(POSTGRESQL_LEDGER_DDL, /CREATE TABLE IF NOT EXISTS retention\.document_registry/);
  assert.match(POSTGRESQL_LEDGER_DDL, /scheduled_deletion_date DATE,/);
  assert.match(POSTGRESQL_LEDGER_DDL, /legal_hold_override BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(POSTGRESQL_LEDGER_DDL, /CREATE POLICY tenant_isolation_document_registry/);
});

test('Legal hold overrides block disposition even after scheduled_deletion_date expires', () => {
  const activeHold: LegalHoldDescriptor = {
    id: 'LH-2026-0048',
    status: 'ACTIVE',
    scopes: ['LEDGER_JOURNALS'],
    coveredRecordIds: ['TAX-2018-1041']
  };

  const pendingReleaseHold: LegalHoldDescriptor = {
    id: 'LH-2026-0052',
    status: 'PENDING_RELEASE',
    scopes: ['EVIDENCE_VAULT'],
    coveredRecordIds: []
  };

  const expiredTaxDoc = RetentionPolicyEngine.buildRegistryEntry({
    documentId: 'TAX-2018-1041',
    title: 'Form 1041 Legacy Archive',
    documentType: 'TAX_RECORD',
    effectiveDate: '2018-04-15',
    activeLegalHolds: [activeHold]
  });

  assert.equal(expiredTaxDoc.scheduled_deletion_date, '2025-04-15');
  assert.equal(expiredTaxDoc.legal_hold_override, true);
  assert.deepEqual(expiredTaxDoc.blocking_hold_ids, ['LH-2026-0048']);

  // Evaluated in 2026-11-27 (well past 2025-04-15) -> must still be BLOCKED_BY_LEGAL_HOLD
  const evalBlocked = RetentionPolicyEngine.evaluateDisposition(
    expiredTaxDoc,
    [activeHold],
    '2026-11-27'
  );
  assert.equal(evalBlocked.outcome, 'BLOCKED_BY_LEGAL_HOLD');
  assert.equal(evalBlocked.canDelete, false);
  assert.equal(evalBlocked.legalHoldOverride, true);

  // Domain-scoped PENDING_RELEASE hold also blocks evidence vault document past expiration
  const expiredEvidence = RetentionPolicyEngine.buildRegistryEntry({
    documentId: 'EV-2020-001',
    title: 'Execution Evidence Packet',
    documentType: 'EVIDENCE_VAULT',
    effectiveDate: '2020-01-10',
    activeLegalHolds: [pendingReleaseHold]
  });
  const evalDomainBlocked = RetentionPolicyEngine.evaluateDisposition(
    expiredEvidence,
    [pendingReleaseHold],
    '2026-11-27'
  );
  assert.equal(evalDomainBlocked.outcome, 'BLOCKED_BY_LEGAL_HOLD');
  assert.equal(evalDomainBlocked.canDelete, false);
  assert.deepEqual(evalDomainBlocked.blockingHoldIds, ['LH-2026-0052']);
});

test('Releasing holds restores purge eligibility while permanent trust instruments remain locked', () => {
  const initialHold: LegalHoldDescriptor = {
    id: 'LH-2025-0019',
    status: 'ACTIVE',
    scopes: ['BENEFICIARY_NOTICES'],
    coveredRecordIds: ['COMM-2024-009']
  };

  const noticeDoc = RetentionPolicyEngine.buildRegistryEntry({
    documentId: 'COMM-2024-009',
    title: '2024 Quarterly Notice',
    documentType: 'BENEFICIARY_NOTICE',
    effectiveDate: '2024-05-01',
    activeLegalHolds: [initialHold]
  });
  assert.equal(noticeDoc.scheduled_deletion_date, '2025-05-01');
  assert.equal(noticeDoc.legal_hold_override, true);

  // Release the hold
  const releasedHold: LegalHoldDescriptor = {
    ...initialHold,
    status: 'RELEASED'
  };

  const [reconciled] = RetentionPolicyEngine.reconcileRegistryWithHolds(
    [noticeDoc],
    [releasedHold]
  );
  assert.equal(reconciled.legal_hold_override, false);
  assert.deepEqual(reconciled.blocking_hold_ids, []);

  // Before scheduled_deletion_date -> SCHEDULED
  const beforeExpiry = RetentionPolicyEngine.evaluateDisposition(
    reconciled,
    [releasedHold],
    '2025-04-30'
  );
  assert.equal(beforeExpiry.outcome, 'SCHEDULED');
  assert.equal(beforeExpiry.canDelete, false);

  // On/after scheduled_deletion_date -> ELIGIBLE_FOR_PURGE
  const afterExpiry = RetentionPolicyEngine.evaluateDisposition(
    reconciled,
    [releasedHold],
    '2026-11-27'
  );
  assert.equal(afterExpiry.outcome, 'ELIGIBLE_FOR_PURGE');
  assert.equal(afterExpiry.canDelete, true);

  // Trust instruments remain PERMANENT_RETENTION even with zero holds
  const trustDoc = RetentionPolicyEngine.buildRegistryEntry({
    documentId: 'TRUST-001',
    title: 'Amended & Restated Trust Agreement',
    documentType: 'TRUST_INSTRUMENT',
    effectiveDate: '2000-01-01',
    activeLegalHolds: []
  });
  const evalTrust = RetentionPolicyEngine.evaluateDisposition(trustDoc, [], '2099-12-31');
  assert.equal(evalTrust.outcome, 'PERMANENT_RETENTION');
  assert.equal(evalTrust.canDelete, false);
  assert.equal(evalTrust.scheduled_deletion_date, null);
});
