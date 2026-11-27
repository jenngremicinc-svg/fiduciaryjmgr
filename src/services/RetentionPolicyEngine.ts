/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-15 Retention Policy Engine & Legal Hold Override Evaluator
 * Defines lifecycle retention rules by document type, calculates `scheduled_deletion_date`
 * for the database registry, and enforces legal hold overrides before any disposition.
 */

export type RetentionDocumentType =
  | 'TRUST_INSTRUMENT'
  | 'TAX_RECORD'
  | 'LEDGER_JOURNAL'
  | 'EVIDENCE_VAULT'
  | 'BENEFICIARY_NOTICE'
  | 'AUDIT_TRAIL'
  | 'DRAFT_INSTRUMENT';

export type RetentionDomainScope =
  | 'TRUST_INSTRUMENT'
  | 'LEDGER_JOURNALS'
  | 'EVIDENCE_VAULT'
  | 'BENEFICIARY_NOTICES'
  | 'AUDIT_TRAIL';

export interface RetentionLifecycleRule {
  documentType: RetentionDocumentType;
  policyCode: string;
  label: string;
  domain: RetentionDomainScope;
  isPermanent: boolean;
  retentionYears: number | null;
  retentionDays: number | null;
  statutoryBasis: string;
}

export interface LegalHoldDescriptor {
  id: string;
  status: 'ACTIVE' | 'PENDING_RELEASE' | 'RELEASED';
  scopes: string[];
  coveredRecordIds: string[];
}

export interface DocumentRegistryEntry {
  id: string;
  document_id: string;
  title: string;
  document_type: RetentionDocumentType;
  retention_domain: RetentionDomainScope;
  policy_code: string;
  effective_date: string;
  scheduled_deletion_date: string | null;
  legal_hold_override: boolean;
  blocking_hold_ids: string[];
}

export type DispositionOutcome =
  | 'BLOCKED_BY_LEGAL_HOLD'
  | 'PERMANENT_RETENTION'
  | 'SCHEDULED'
  | 'ELIGIBLE_FOR_PURGE';

export interface DispositionEvaluation {
  documentId: string;
  documentType: RetentionDocumentType;
  policyCode: string;
  outcome: DispositionOutcome;
  canDelete: boolean;
  legalHoldOverride: boolean;
  blockingHoldIds: string[];
  scheduled_deletion_date: string | null;
  reason: string;
}

const RETENTION_RULES: Record<RetentionDocumentType, RetentionLifecycleRule> = {
  TRUST_INSTRUMENT: {
    documentType: 'TRUST_INSTRUMENT',
    policyCode: 'RET-TRUST-PERM',
    label: 'Trust Instrument (Permanent)',
    domain: 'TRUST_INSTRUMENT',
    isPermanent: true,
    retentionYears: null,
    retentionDays: null,
    statutoryBasis: 'Uniform Trust Code § 810 · Permanent governing instrument preservation'
  },
  TAX_RECORD: {
    documentType: 'TAX_RECORD',
    policyCode: 'RET-TAX-07',
    label: 'Fiduciary Tax Return / Schedule K-1 (7 Years)',
    domain: 'LEDGER_JOURNALS',
    isPermanent: false,
    retentionYears: 7,
    retentionDays: null,
    statutoryBasis: 'IRC § 6501 · Form 1041 & tax examination retention window (7 years)'
  },
  LEDGER_JOURNAL: {
    documentType: 'LEDGER_JOURNAL',
    policyCode: 'RET-FIN-07',
    label: 'Fiduciary Ledger & Journal (7 Years)',
    domain: 'LEDGER_JOURNALS',
    isPermanent: false,
    retentionYears: 7,
    retentionDays: null,
    statutoryBasis: 'UFIPA double-entry accounting record retention (7 years)'
  },
  EVIDENCE_VAULT: {
    documentType: 'EVIDENCE_VAULT',
    policyCode: 'RET-EVD-05',
    label: 'Execution & KBA Evidence Vault (5 Years)',
    domain: 'EVIDENCE_VAULT',
    isPermanent: false,
    retentionYears: 5,
    retentionDays: null,
    statutoryBasis: 'ESIGN / UETA cryptographic execution artifact retention (5 years)'
  },
  BENEFICIARY_NOTICE: {
    documentType: 'BENEFICIARY_NOTICE',
    policyCode: 'RET-COMM-01',
    label: 'Beneficiary Notice Archive (1 Year)',
    domain: 'BENEFICIARY_NOTICES',
    isPermanent: false,
    retentionYears: 1,
    retentionDays: null,
    statutoryBasis: 'Routine fiduciary notice lifecycle (1 year)'
  },
  AUDIT_TRAIL: {
    documentType: 'AUDIT_TRAIL',
    policyCode: 'RET-AUD-PERM',
    label: 'Evidentiary Audit Hash Chain (Permanent)',
    domain: 'AUDIT_TRAIL',
    isPermanent: true,
    retentionYears: null,
    retentionDays: null,
    statutoryBasis: 'FND-04 immutable evidentiary audit chain (permanent)'
  },
  DRAFT_INSTRUMENT: {
    documentType: 'DRAFT_INSTRUMENT',
    policyCode: 'RET-DRAFT-90D',
    label: 'Unexecuted Working Draft (90 Days)',
    domain: 'TRUST_INSTRUMENT',
    isPermanent: false,
    retentionYears: null,
    retentionDays: 90,
    statutoryBasis: 'Ephemeral unexecuted draft purge schedule (90 days)'
  }
};

function parseIsoDateUtc(dateStr: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid ISO date string "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new Error(`Calendar date "${dateStr}" is invalid.`);
  }
  return dt;
}

function formatIsoDateUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export class RetentionPolicyEngine {
  public static getRule(documentType: RetentionDocumentType): RetentionLifecycleRule {
    return RETENTION_RULES[documentType];
  }

  public static listRules(): RetentionLifecycleRule[] {
    return Object.values(RETENTION_RULES);
  }

  /**
   * Computes `scheduled_deletion_date` (ISO YYYY-MM-DD) from document type and effective date,
   * returning `null` for permanent records such as executed trust instruments and audit trails.
   */
  public static calculateScheduledDeletionDate(
    documentType: RetentionDocumentType,
    effectiveDate: string
  ): string | null {
    const rule = this.getRule(documentType);
    const base = parseIsoDateUtc(effectiveDate);

    if (rule.isPermanent) {
      return null;
    }

    if (rule.retentionYears !== null) {
      const targetYear = base.getUTCFullYear() + rule.retentionYears;
      const month = base.getUTCMonth();
      const day = base.getUTCDate();
      // Clamp Feb 29 to Feb 28 in non-leap target years
      const candidate = new Date(Date.UTC(targetYear, month, day));
      if (candidate.getUTCMonth() !== month) {
        return formatIsoDateUtc(new Date(Date.UTC(targetYear, month + 1, 0)));
      }
      return formatIsoDateUtc(candidate);
    }

    if (rule.retentionDays !== null) {
      const candidate = new Date(base.getTime() + rule.retentionDays * 86400000);
      return formatIsoDateUtc(candidate);
    }

    return null;
  }

  /**
   * Finds all active or pending-release legal holds that apply to a document by explicit
   * record identifier or retention domain scope.
   */
  public static findBlockingHolds(
    documentId: string,
    retentionDomain: RetentionDomainScope,
    legalHolds: readonly LegalHoldDescriptor[]
  ): LegalHoldDescriptor[] {
    const normalizedId = documentId.trim().toLowerCase();
    return legalHolds.filter(hold => {
      if (hold.status !== 'ACTIVE' && hold.status !== 'PENDING_RELEASE') {
        return false;
      }
      const matchesId = hold.coveredRecordIds.some(
        recId => recId.trim().toLowerCase() === normalizedId
      );
      const matchesDomain = hold.scopes.includes(retentionDomain);
      return matchesId || matchesDomain;
    });
  }

  /**
   * Constructs a database registry entry with computed `scheduled_deletion_date`
   * and evaluated legal hold overrides.
   */
  public static buildRegistryEntry(params: {
    id?: string;
    documentId: string;
    title: string;
    documentType: RetentionDocumentType;
    effectiveDate: string;
    activeLegalHolds?: readonly LegalHoldDescriptor[];
  }): DocumentRegistryEntry {
    const rule = this.getRule(params.documentType);
    const scheduledDeletionDate = this.calculateScheduledDeletionDate(
      params.documentType,
      params.effectiveDate
    );
    const blockingHolds = this.findBlockingHolds(
      params.documentId,
      rule.domain,
      params.activeLegalHolds || []
    );

    return {
      id: params.id || `reg_${params.documentId.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      document_id: params.documentId,
      title: params.title,
      document_type: params.documentType,
      retention_domain: rule.domain,
      policy_code: rule.policyCode,
      effective_date: params.effectiveDate,
      scheduled_deletion_date: scheduledDeletionDate,
      legal_hold_override: blockingHolds.length > 0,
      blocking_hold_ids: blockingHolds.map(h => h.id)
    };
  }

  /**
   * Re-evaluates all registry entries against the current set of legal holds.
   */
  public static reconcileRegistryWithHolds(
    entries: readonly DocumentRegistryEntry[],
    legalHolds: readonly LegalHoldDescriptor[]
  ): DocumentRegistryEntry[] {
    return entries.map(entry => {
      const blocking = this.findBlockingHolds(
        entry.document_id,
        entry.retention_domain,
        legalHolds
      );
      return {
        ...entry,
        legal_hold_override: blocking.length > 0,
        blocking_hold_ids: blocking.map(h => h.id)
      };
    });
  }

  /**
   * Evaluates whether a document in the registry can be purged on `asOfDate`.
   * Active/pending legal holds unconditionally override any scheduled deletion date.
   */
  public static evaluateDisposition(
    entry: DocumentRegistryEntry,
    legalHolds: readonly LegalHoldDescriptor[],
    asOfDate: string = new Date().toISOString().split('T')[0]
  ): DispositionEvaluation {
    parseIsoDateUtc(asOfDate);
    const rule = this.getRule(entry.document_type);
    const blockingHolds = this.findBlockingHolds(
      entry.document_id,
      entry.retention_domain,
      legalHolds
    );
    const blockingHoldIds = blockingHolds.map(h => h.id);

    if (blockingHoldIds.length > 0) {
      return {
        documentId: entry.document_id,
        documentType: entry.document_type,
        policyCode: entry.policy_code,
        outcome: 'BLOCKED_BY_LEGAL_HOLD',
        canDelete: false,
        legalHoldOverride: true,
        blockingHoldIds,
        scheduled_deletion_date: entry.scheduled_deletion_date,
        reason: `Legal hold override active (${blockingHoldIds.join(', ')}): automatic deletion blocked regardless of scheduled deletion date.`
      };
    }

    if (rule.isPermanent || entry.scheduled_deletion_date === null) {
      return {
        documentId: entry.document_id,
        documentType: entry.document_type,
        policyCode: entry.policy_code,
        outcome: 'PERMANENT_RETENTION',
        canDelete: false,
        legalHoldOverride: false,
        blockingHoldIds: [],
        scheduled_deletion_date: null,
        reason: `${rule.label} requires permanent preservation (${rule.policyCode}).`
      };
    }

    if (asOfDate < entry.scheduled_deletion_date) {
      return {
        documentId: entry.document_id,
        documentType: entry.document_type,
        policyCode: entry.policy_code,
        outcome: 'SCHEDULED',
        canDelete: false,
        legalHoldOverride: false,
        blockingHoldIds: [],
        scheduled_deletion_date: entry.scheduled_deletion_date,
        reason: `Retained under ${entry.policy_code} until scheduled deletion date ${entry.scheduled_deletion_date}.`
      };
    }

    return {
      documentId: entry.document_id,
      documentType: entry.document_type,
      policyCode: entry.policy_code,
      outcome: 'ELIGIBLE_FOR_PURGE',
      canDelete: true,
      legalHoldOverride: false,
      blockingHoldIds: [],
      scheduled_deletion_date: entry.scheduled_deletion_date,
      reason: `Scheduled deletion date ${entry.scheduled_deletion_date} reached with zero active legal hold overrides.`
    };
  }
}
