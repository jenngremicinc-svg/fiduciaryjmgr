/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-15 Legal Hold Manager & Lifecycle Deletion Blocker
 * File: src/components/LegalHoldManager.tsx
 */

import React, { useState, useMemo } from 'react';
import {
  Scale,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Search,
  Plus,
  CheckCircle2,
  XCircle,
  Play,
  FileWarning,
  X,
  Eye,
  Unlock,
  Clock,
  LogIn,
  Database,
  CalendarClock,
  FileText
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  RetentionPolicyEngine,
  RetentionDocumentType,
  DocumentRegistryEntry,
  DispositionOutcome
} from '../services/RetentionPolicyEngine';

export type LegalHoldStatus = 'ACTIVE' | 'PENDING_RELEASE' | 'RELEASED';

export type LegalHoldTrigger =
  | 'LITIGATION'
  | 'REGULATORY_INQUIRY'
  | 'TAX_AUDIT'
  | 'BENEFICIARY_DISPUTE'
  | 'INTERNAL_INVESTIGATION';

export type RetentionDomain =
  | 'TRUST_INSTRUMENT'
  | 'LEDGER_JOURNALS'
  | 'EVIDENCE_VAULT'
  | 'BENEFICIARY_NOTICES'
  | 'AUDIT_TRAIL';

export interface LegalHoldRecord {
  id: string;
  matterTitle: string;
  caseReference: string;
  trigger: LegalHoldTrigger;
  custodian: string;
  issuingAuthority: string;
  scopes: RetentionDomain[];
  coveredRecordIds: string[];
  protectedRecordCount: number;
  effectiveAt: string;
  reviewDate: string;
  releasedAt?: string;
  releaseAuthorizationRef?: string;
  status: LegalHoldStatus;
  preservationDirective: string;
}

export interface PurgeCheckLogEntry {
  id: string;
  checkedAt: string;
  recordId: string;
  documentType: RetentionDocumentType;
  domain: RetentionDomain;
  scheduledDeletionDate: string | null;
  outcome: DispositionOutcome;
  blockingHoldIds: string[];
  reason: string;
}

interface Props {
  trustId?: string;
}

const DOMAIN_LABELS: Record<RetentionDomain, string> = {
  TRUST_INSTRUMENT: 'Trust Instruments',
  LEDGER_JOURNALS: 'Ledger & Journals',
  EVIDENCE_VAULT: 'Evidence Vault',
  BENEFICIARY_NOTICES: 'Beneficiary Notices',
  AUDIT_TRAIL: 'Audit Trail'
};

const TRIGGER_LABELS: Record<LegalHoldTrigger, string> = {
  LITIGATION: 'Litigation',
  REGULATORY_INQUIRY: 'Regulatory Inquiry',
  TAX_AUDIT: 'Tax Audit',
  BENEFICIARY_DISPUTE: 'Beneficiary Dispute',
  INTERNAL_INVESTIGATION: 'Internal Investigation'
};

const INITIAL_LEGAL_HOLDS: LegalHoldRecord[] = [
  {
    id: 'LH-2026-0041',
    matterTitle: 'Sterling Remainderman Accounting Challenge',
    caseReference: 'SUP-CA-2026-88412',
    trigger: 'BENEFICIARY_DISPUTE',
    custodian: 'Marcus Vance, Esq.',
    issuingAuthority: 'Superior Court Probate Division',
    scopes: ['TRUST_INSTRUMENT', 'LEDGER_JOURNALS', 'BENEFICIARY_NOTICES'],
    coveredRecordIds: ['JE-2026-0092', 'DOC-2026-0049219', 'COMM-2025-118'],
    protectedRecordCount: 148,
    effectiveAt: '2026-09-14',
    reviewDate: '2027-03-14',
    status: 'ACTIVE',
    preservationDirective:
      'Preserve all UFIPA principal/income allocation worksheets, trust amendments, and beneficiary distribution notices without alteration or automated purge.'
  },
  {
    id: 'LH-2026-0048',
    matterTitle: 'IRS Form 1041 Fiduciary Examination (TY 2024–2025)',
    caseReference: 'IRS-EXAM-99201-W',
    trigger: 'TAX_AUDIT',
    custodian: 'Sarah Chen, CPA',
    issuingAuthority: 'Internal Revenue Service — Estate & Gift',
    scopes: ['LEDGER_JOURNALS', 'EVIDENCE_VAULT', 'AUDIT_TRAIL'],
    coveredRecordIds: ['JE-2026-0093', 'EV-9910', 'TAX-2025-1041'],
    protectedRecordCount: 312,
    effectiveAt: '2026-10-02',
    reviewDate: '2027-04-02',
    status: 'ACTIVE',
    preservationDirective:
      'Suspend scheduled archival purge of custodial 1099-DIV statements, capital gain tax lots, and cryptographic audit chain checkpoints.'
  },
  {
    id: 'LH-2026-0052',
    matterTitle: 'OCC Payment Rail Reconciliation Inquiry',
    caseReference: 'OCC-SUP-2026-119',
    trigger: 'REGULATORY_INQUIRY',
    custodian: 'Elena Rostova (Compliance)',
    issuingAuthority: 'Office of the Comptroller of the Currency',
    scopes: ['EVIDENCE_VAULT', 'AUDIT_TRAIL'],
    coveredRecordIds: ['PAY-2026-0921', 'REC-2026-02'],
    protectedRecordCount: 84,
    effectiveAt: '2026-11-05',
    reviewDate: '2027-02-05',
    status: 'PENDING_RELEASE',
    preservationDirective:
      'Retain wire instruction authorization certificates and bank statement reconciliation logs pending final supervisory closure letter.'
  },
  {
    id: 'LH-2025-0019',
    matterTitle: 'Commercial Lease Assignment Verification',
    caseReference: 'ARB-2025-4402',
    trigger: 'LITIGATION',
    custodian: 'Marcus Vance, Esq.',
    issuingAuthority: 'Private Arbitration Stipulation #4402',
    scopes: ['TRUST_INSTRUMENT'],
    coveredRecordIds: ['LEASE-2024-400'],
    protectedRecordCount: 27,
    effectiveAt: '2025-06-10',
    reviewDate: '2026-06-10',
    releasedAt: '2026-07-18',
    releaseAuthorizationRef: 'STIP-ORDER-2026-0718',
    status: 'RELEASED',
    preservationDirective:
      'Preservation hold lifted following executed settlement stipulation; standard 7-year statutory retention resumes.'
  }
];

const DOC_TYPE_LABELS: Record<RetentionDocumentType, string> = {
  TRUST_INSTRUMENT: 'Trust Instrument (Permanent)',
  TAX_RECORD: 'Tax Record / 1041 (7 Years)',
  LEDGER_JOURNAL: 'Ledger & Journal (7 Years)',
  EVIDENCE_VAULT: 'Evidence Vault (5 Years)',
  BENEFICIARY_NOTICE: 'Beneficiary Notice (1 Year)',
  AUDIT_TRAIL: 'Audit Hash Trail (Permanent)',
  DRAFT_INSTRUMENT: 'Working Draft (90 Days)'
};

const INITIAL_REGISTRY_SEED: Array<{
  documentId: string;
  title: string;
  documentType: RetentionDocumentType;
  effectiveDate: string;
}> = [
  {
    documentId: 'DOC-2026-0049219',
    title: 'Recorded Grant Deed & Trust Certification',
    documentType: 'TRUST_INSTRUMENT',
    effectiveDate: '2026-01-15'
  },
  {
    documentId: 'TAX-2025-1041',
    title: 'Form 1041 Fiduciary Income Tax Filing (Legacy Archive)',
    documentType: 'TAX_RECORD',
    effectiveDate: '2018-04-15'
  },
  {
    documentId: 'JE-2026-0092',
    title: 'Quarterly Liquidity Allocation Journal',
    documentType: 'LEDGER_JOURNAL',
    effectiveDate: '2026-09-30'
  },
  {
    documentId: 'EV-9910',
    title: 'KBA & Webhook Execution Passport',
    documentType: 'EVIDENCE_VAULT',
    effectiveDate: '2021-10-12'
  },
  {
    documentId: 'COMM-2025-118',
    title: 'Beneficiary Quarterly Distribution Notice Archive',
    documentType: 'BENEFICIARY_NOTICE',
    effectiveDate: '2025-11-01'
  },
  {
    documentId: 'LEASE-2024-400',
    title: 'Expired Commercial Lease Draft',
    documentType: 'DRAFT_INSTRUMENT',
    effectiveDate: '2024-06-01'
  },
  {
    documentId: 'AUD-CHAIN-001',
    title: 'FND-04 SHA-256 Evidentiary Audit Chain Checkpoint',
    documentType: 'AUDIT_TRAIL',
    effectiveDate: '2026-01-01'
  }
];

const INITIAL_REGISTRY_ENTRIES: DocumentRegistryEntry[] = INITIAL_REGISTRY_SEED.map(item =>
  RetentionPolicyEngine.buildRegistryEntry({
    ...item,
    activeLegalHolds: INITIAL_LEGAL_HOLDS
  })
);

export const LegalHoldManager: React.FC<Props> = ({ trustId }) => {
  const { user, authReady, signInWithGoogle, isSigningIn } = useFirebase();
  const [holds, setHolds] = useState<LegalHoldRecord[]>(INITIAL_LEGAL_HOLDS);
  const [rawRegistryEntries, setRawRegistryEntries] = useState<DocumentRegistryEntry[]>(
    INITIAL_REGISTRY_ENTRIES
  );
  const [loadingHolds, setLoadingHolds] = useState(false);
  const [loadingRegistry, setLoadingRegistry] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | LegalHoldStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Deletion cycle evaluator state
  const [selectedRecordId, setSelectedRecordId] = useState<string>(
    INITIAL_REGISTRY_ENTRIES[4].document_id
  );
  const [customRecordId, setCustomRecordId] = useState<string>('');
  const [selectedDocType, setSelectedDocType] = useState<RetentionDocumentType>('BENEFICIARY_NOTICE');
  const [simulationDate, setSimulationDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [purgeLog, setPurgeLog] = useState<PurgeCheckLogEntry[]>([
    {
      id: 'chk-init-1',
      checkedAt: '2026-11-27T09:45:00Z',
      recordId: 'COMM-2025-118',
      documentType: 'BENEFICIARY_NOTICE',
      domain: 'BENEFICIARY_NOTICES',
      scheduledDeletionDate: '2026-11-01',
      outcome: 'BLOCKED_BY_LEGAL_HOLD',
      blockingHoldIds: ['LH-2026-0041'],
      reason: 'Legal hold override active (LH-2026-0041): automatic deletion blocked regardless of scheduled deletion date.'
    },
    {
      id: 'chk-init-2',
      checkedAt: '2026-11-27T08:15:00Z',
      recordId: 'LEASE-2024-400',
      documentType: 'DRAFT_INSTRUMENT',
      domain: 'TRUST_INSTRUMENT',
      scheduledDeletionDate: '2024-08-30',
      outcome: 'ELIGIBLE_FOR_PURGE',
      blockingHoldIds: [],
      reason: 'Scheduled deletion date 2024-08-30 reached with zero active legal hold overrides.'
    }
  ]);

  // Modal / Drawer states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRegisterDocModal, setShowRegisterDocModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [inspectedHold, setInspectedHold] = useState<LegalHoldRecord | null>(null);
  const [releaseTargetHold, setReleaseTargetHold] = useState<LegalHoldRecord | null>(null);
  const [releaseAuthRef, setReleaseAuthRef] = useState('');

  // Register Document form state
  const [newRegDocId, setNewRegDocId] = useState('');
  const [newRegTitle, setNewRegTitle] = useState('');
  const [newRegDocType, setNewRegDocType] = useState<RetentionDocumentType>('TAX_RECORD');
  const [newRegEffectiveDate, setNewRegEffectiveDate] = useState(
    new Date().toISOString().split('T')[0]
  );

  // Create Hold form state
  const [newMatterTitle, setNewMatterTitle] = useState('');
  const [newCaseRef, setNewCaseRef] = useState('');
  const [newTrigger, setNewTrigger] = useState<LegalHoldTrigger>('LITIGATION');
  const [newCustodian, setNewCustodian] = useState('Marcus Vance, Esq.');
  const [newAuthority, setNewAuthority] = useState('General Counsel Directive');
  const [newScopes, setNewScopes] = useState<RetentionDomain[]>(['LEDGER_JOURNALS', 'EVIDENCE_VAULT']);
  const [newRecordIds, setNewRecordIds] = useState('');
  const [newDirective, setNewDirective] = useState('');

  React.useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setHolds(INITIAL_LEGAL_HOLDS);
      setLoadingHolds(false);
      return;
    }

    setLoadingHolds(true);
    const holdsQuery = query(
      collection(db, 'legalHolds'),
      where('ownerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      holdsQuery,
      snapshot => {
        const synced: LegalHoldRecord[] = snapshot.docs.map(docSnap => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            matterTitle: String(data.matterTitle || ''),
            caseReference: String(data.caseReference || ''),
            trigger: (data.trigger as LegalHoldTrigger) || 'LITIGATION',
            custodian: String(data.custodian || ''),
            issuingAuthority: String(data.issuingAuthority || ''),
            scopes: Array.isArray(data.scopes) ? (data.scopes as RetentionDomain[]) : ['TRUST_INSTRUMENT'],
            coveredRecordIds: Array.isArray(data.coveredRecordIds) ? data.coveredRecordIds.map(String) : [],
            protectedRecordCount: Number(data.protectedRecordCount ?? 0),
            effectiveAt: String(data.effectiveAt || ''),
            reviewDate: String(data.reviewDate || ''),
            releasedAt: data.releasedAt ? String(data.releasedAt) : undefined,
            releaseAuthorizationRef: data.releaseAuthorizationRef ? String(data.releaseAuthorizationRef) : undefined,
            status: (data.status as LegalHoldStatus) || 'ACTIVE',
            preservationDirective: String(data.preservationDirective || '')
          };
        });
        synced.sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
        setHolds(synced);
        setLoadingHolds(false);
      },
      error => {
        setLoadingHolds(false);
        handleFirestoreError(error, OperationType.LIST, 'legalHolds');
      }
    );

    return () => unsubscribe();
  }, [authReady, user]);

  React.useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setRawRegistryEntries(INITIAL_REGISTRY_ENTRIES);
      setLoadingRegistry(false);
      return;
    }

    setLoadingRegistry(true);
    const registryQuery = query(
      collection(db, 'retentionRegistry'),
      where('ownerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      registryQuery,
      snapshot => {
        const synced: DocumentRegistryEntry[] = snapshot.docs.map(docSnap => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            document_id: String(data.document_id || ''),
            title: String(data.title || ''),
            document_type: (data.document_type as RetentionDocumentType) || 'TRUST_INSTRUMENT',
            retention_domain: (data.retention_domain as RetentionDomain) || 'TRUST_INSTRUMENT',
            policy_code: String(data.policy_code || ''),
            effective_date: String(data.effective_date || ''),
            scheduled_deletion_date:
              data.scheduled_deletion_date === null
                ? null
                : String(data.scheduled_deletion_date || ''),
            legal_hold_override: Boolean(data.legal_hold_override),
            blocking_hold_ids: []
          };
        });
        synced.sort((a, b) => a.document_id.localeCompare(b.document_id));
        setRawRegistryEntries(synced);
        setLoadingRegistry(false);
      },
      error => {
        setLoadingRegistry(false);
        handleFirestoreError(error, OperationType.LIST, 'retentionRegistry');
      }
    );

    return () => unsubscribe();
  }, [authReady, user]);

  const registryEntries = useMemo(
    () => RetentionPolicyEngine.reconcileRegistryWithHolds(rawRegistryEntries, holds),
    [rawRegistryEntries, holds]
  );

  const activeHolds = useMemo(
    () => holds.filter(h => h.status === 'ACTIVE' || h.status === 'PENDING_RELEASE'),
    [holds]
  );

  const totalProtectedRecords = useMemo(
    () => activeHolds.reduce((sum, h) => sum + h.protectedRecordCount, 0),
    [activeHolds]
  );

  const blockedCyclesCount = useMemo(
    () =>
      purgeLog.filter(
        entry =>
          entry.outcome === 'BLOCKED_BY_LEGAL_HOLD' || entry.outcome === 'PERMANENT_RETENTION'
      ).length,
    [purgeLog]
  );

  const filteredHolds = useMemo(() => {
    return holds.filter(h => {
      const matchesStatus = statusFilter === 'ALL' || h.status === statusFilter;
      const q = searchTerm.trim().toLowerCase();
      if (!q) return matchesStatus;
      const matchesSearch =
        h.id.toLowerCase().includes(q) ||
        h.matterTitle.toLowerCase().includes(q) ||
        h.caseReference.toLowerCase().includes(q) ||
        h.custodian.toLowerCase().includes(q) ||
        h.coveredRecordIds.some(r => r.toLowerCase().includes(q));
      return matchesStatus && matchesSearch;
    });
  }, [holds, statusFilter, searchTerm]);

  const handleSelectTarget = (recId: string) => {
    setSelectedRecordId(recId);
    const preset = registryEntries.find(t => t.document_id === recId);
    if (preset) {
      setSelectedDocType(preset.document_type);
    }
  };

  const evaluateDeletionCycle = () => {
    const customId = customRecordId.trim();
    const matchedEntry = !customId
      ? registryEntries.find(e => e.document_id === selectedRecordId)
      : registryEntries.find(e => e.document_id.toLowerCase() === customId.toLowerCase());

    const targetEntry: DocumentRegistryEntry =
      matchedEntry ||
      RetentionPolicyEngine.buildRegistryEntry({
        documentId: customId || selectedRecordId,
        title: 'Ad-Hoc Registry Target',
        documentType: selectedDocType,
        effectiveDate: simulationDate,
        activeLegalHolds: holds
      });

    let evaluation;
    try {
      evaluation = RetentionPolicyEngine.evaluateDisposition(
        targetEntry,
        holds,
        simulationDate
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid simulation date.');
      return;
    }

    const entry: PurgeCheckLogEntry = {
      id: `chk-${Date.now()}`,
      checkedAt: new Date().toISOString(),
      recordId: evaluation.documentId,
      documentType: evaluation.documentType,
      domain: targetEntry.retention_domain,
      scheduledDeletionDate: evaluation.scheduled_deletion_date,
      outcome: evaluation.outcome,
      blockingHoldIds: evaluation.blockingHoldIds,
      reason: evaluation.reason
    };

    setPurgeLog(prev => [entry, ...prev]);
  };

  const syncRegistryOverridesToFirestore = async (nextHolds: LegalHoldRecord[]) => {
    if (!user || rawRegistryEntries.length === 0) return;
    const reconciled = RetentionPolicyEngine.reconcileRegistryWithHolds(
      rawRegistryEntries,
      nextHolds
    );
    for (const item of reconciled) {
      const existing = rawRegistryEntries.find(r => r.id === item.id);
      if (existing && existing.legal_hold_override !== item.legal_hold_override) {
        try {
          await updateDoc(doc(db, 'retentionRegistry', item.id), {
            legal_hold_override: item.legal_hold_override,
            scheduled_deletion_date: item.scheduled_deletion_date,
            updatedAt: serverTimestamp()
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `retentionRegistry/${item.id}`);
        }
      }
    }
  };

  const handleToggleScope = (domain: RetentionDomain) => {
    setNewScopes(prev =>
      prev.includes(domain) ? prev.filter(d => d !== domain) : [...prev, domain]
    );
  };

  const handleSeedDefaultHolds = async () => {
    if (!user) return;
    setFormError(null);
    for (const sample of INITIAL_LEGAL_HOLDS.filter(h => h.status !== 'RELEASED')) {
      try {
        await setDoc(doc(db, 'legalHolds', sample.id), {
          id: sample.id,
          ownerId: user.uid,
          matterTitle: sample.matterTitle.slice(0, 160),
          caseReference: sample.caseReference.slice(0, 64),
          trigger: sample.trigger,
          custodian: sample.custodian.slice(0, 120),
          issuingAuthority: sample.issuingAuthority.slice(0, 120),
          scopes: sample.scopes.slice(0, 10),
          coveredRecordIds: sample.coveredRecordIds.slice(0, 20),
          protectedRecordCount: sample.protectedRecordCount,
          effectiveAt: sample.effectiveAt,
          reviewDate: sample.reviewDate,
          status: 'ACTIVE',
          preservationDirective: sample.preservationDirective.slice(0, 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `legalHolds/${sample.id}`);
      }
    }
  };

  const handleSeedRegistry = async () => {
    if (!user) return;
    setFormError(null);
    for (const seedItem of INITIAL_REGISTRY_SEED) {
      const built = RetentionPolicyEngine.buildRegistryEntry({
        ...seedItem,
        activeLegalHolds: holds
      });
      const safeId = built.id.slice(0, 128);
      try {
        await setDoc(doc(db, 'retentionRegistry', safeId), {
          id: safeId,
          ownerId: user.uid,
          document_id: built.document_id.slice(0, 128),
          title: built.title.slice(0, 200),
          document_type: built.document_type,
          retention_domain: built.retention_domain,
          policy_code: built.policy_code.slice(0, 32),
          effective_date: built.effective_date,
          scheduled_deletion_date: built.scheduled_deletion_date,
          legal_hold_override: built.legal_hold_override,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `retentionRegistry/${safeId}`);
      }
    }
  };

  const handleRegisterDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const docIdTrimmed = newRegDocId.trim();
    const titleTrimmed = newRegTitle.trim();
    if (docIdTrimmed.length < 2) {
      setFormError('Document ID must be at least 2 characters.');
      return;
    }
    if (titleTrimmed.length < 3) {
      setFormError('Document title must be at least 3 characters.');
      return;
    }

    let built: DocumentRegistryEntry;
    try {
      built = RetentionPolicyEngine.buildRegistryEntry({
        documentId: docIdTrimmed.slice(0, 128),
        title: titleTrimmed.slice(0, 200),
        documentType: newRegDocType,
        effectiveDate: newRegEffectiveDate,
        activeLegalHolds: holds
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid effective date.');
      return;
    }

    const safeId = built.id.slice(0, 128);
    if (user) {
      try {
        await setDoc(doc(db, 'retentionRegistry', safeId), {
          id: safeId,
          ownerId: user.uid,
          document_id: built.document_id,
          title: built.title,
          document_type: built.document_type,
          retention_domain: built.retention_domain,
          policy_code: built.policy_code,
          effective_date: built.effective_date,
          scheduled_deletion_date: built.scheduled_deletion_date,
          legal_hold_override: built.legal_hold_override,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        const idToken = await user.getIdToken();
        void fetch('/api/retention-registry', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            documentId: built.document_id,
            title: built.title,
            documentType: built.document_type,
            retentionDomain: built.retention_domain,
            policyCode: built.policy_code,
            effectiveDate: built.effective_date,
            scheduledDeletionDate: built.scheduled_deletion_date,
            legalHoldOverride: built.legal_hold_override
          })
        }).catch(err => console.error('Cloud SQL registry sync failed:', err));
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `retentionRegistry/${safeId}`);
      }
    } else {
      setRawRegistryEntries(prev => {
        const withoutDup = prev.filter(item => item.id !== safeId);
        return [{ ...built, id: safeId }, ...withoutDup];
      });
    }

    setShowRegisterDocModal(false);
    setNewRegDocId('');
    setNewRegTitle('');
  };

  const handleCreateHold = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (newMatterTitle.trim().length < 3) {
      setFormError('Matter title must be at least 3 characters.');
      return;
    }
    if (newCaseRef.trim().length < 2) {
      setFormError('Case / docket reference must be at least 2 characters.');
      return;
    }
    if (newScopes.length === 0) {
      setFormError('Select at least one protected fiduciary scope.');
      return;
    }

    const parsedRecords = newRecordIds
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 20);

    const holdId = `LH-2026-${String(Math.floor(60 + Math.random() * 900)).padStart(4, '0')}`;
    const coveredRecords = parsedRecords.length > 0 ? parsedRecords : ['ALL-SCOPED-RECORDS'];
    const protectedCount = Math.max(12, parsedRecords.length * 18 + newScopes.length * 24);
    const effectiveDate = new Date().toISOString().split('T')[0];
    const reviewDate = new Date(Date.now() + 180 * 86400000).toISOString().split('T')[0];
    const directive = (
      newDirective.trim() ||
      'Suspend automated retention purging and enforce immutable preservation across designated fiduciary scopes.'
    ).slice(0, 1000);

    const created: LegalHoldRecord = {
      id: holdId,
      matterTitle: newMatterTitle.trim(),
      caseReference: newCaseRef.trim(),
      trigger: newTrigger,
      custodian: newCustodian.trim() || 'Fiduciary Compliance',
      issuingAuthority: newAuthority.trim() || 'Internal Counsel',
      scopes: newScopes,
      coveredRecordIds: coveredRecords,
      protectedRecordCount: protectedCount,
      effectiveAt: effectiveDate,
      reviewDate,
      status: 'ACTIVE',
      preservationDirective: directive
    };

    if (user) {
      try {
        await setDoc(doc(db, 'legalHolds', holdId), {
          id: holdId,
          ownerId: user.uid,
          matterTitle: created.matterTitle.slice(0, 160),
          caseReference: created.caseReference.slice(0, 64),
          trigger: created.trigger,
          custodian: created.custodian.slice(0, 120),
          issuingAuthority: created.issuingAuthority.slice(0, 120),
          scopes: created.scopes.slice(0, 10),
          coveredRecordIds: coveredRecords,
          protectedRecordCount: protectedCount,
          effectiveAt: effectiveDate,
          reviewDate,
          status: 'ACTIVE',
          preservationDirective: directive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        await syncRegistryOverridesToFirestore([created, ...holds]);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `legalHolds/${holdId}`);
      }
    } else {
      setHolds(prev => [created, ...prev]);
    }

    setShowCreateModal(false);
    setNewMatterTitle('');
    setNewCaseRef('');
    setNewRecordIds('');
    setNewDirective('');
  };

  const handleAuthorizeRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!releaseTargetHold) return;
    if (releaseAuthRef.trim().length < 3) {
      setFormError('Release authorization reference must be at least 3 characters.');
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const authRef = releaseAuthRef.trim().slice(0, 128);
    const updatedHolds = holds.map(h =>
      h.id === releaseTargetHold.id
        ? {
            ...h,
            status: 'RELEASED' as const,
            releasedAt: today,
            releaseAuthorizationRef: authRef
          }
        : h
    );

    if (user) {
      try {
        await updateDoc(doc(db, 'legalHolds', releaseTargetHold.id), {
          status: 'RELEASED',
          releasedAt: today,
          releaseAuthorizationRef: authRef,
          updatedAt: serverTimestamp()
        });
        await syncRegistryOverridesToFirestore(updatedHolds);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `legalHolds/${releaseTargetHold.id}`);
      }
    } else {
      setHolds(updatedHolds);
    }

    setReleaseTargetHold(null);
    setReleaseAuthRef('');
  };

  const latestCheck = purgeLog[0];

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-6 px-4 sm:px-6">
      {/* Header Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
            <Scale className="w-4 h-4 shrink-0" />
            <span>Data Governance &amp; Preservation Controls</span>
            {trustId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-400 tabular-nums">{trustId}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-slate-400">
              {user ? 'Synced with Firestore' : 'Local Preview Mode'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Legal Hold &amp; Deletion Prevention Manager
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Enforce litigation and regulatory preservation directives to suspend automated retention purges across fiduciary instruments, double-entry journals, and audit evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto shrink-0">
          {!user && (
            <button
              onClick={signInWithGoogle}
              disabled={isSigningIn}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4 text-amber-400" />
              <span>{isSigningIn ? 'Signing in...' : 'Sign in to Sync'}</span>
            </button>
          )}
          <button
            onClick={() => setShowRulesModal(true)}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-4 h-4 text-amber-400" />
            <span>Retention Rules</span>
          </button>
          <button
            onClick={() => setShowRegisterDocModal(true)}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-amber-400" />
            <span>Register Document</span>
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Issue Legal Hold</span>
          </button>
        </div>
      </div>

      {formError && (
        <div className="bg-rose-950/40 border border-rose-800/70 rounded-xl p-4 flex items-center justify-between gap-3 text-sm text-rose-200">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{formError}</span>
          </div>
          <button
            onClick={() => setFormError(null)}
            className="text-rose-300 hover:text-white p-1 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-1">
          <span className="text-xs font-medium text-slate-400">Active &amp; Pending Holds</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {activeHolds.length}
          </div>
          <div className="text-xs text-amber-400 flex items-center gap-1.5 pt-1">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Purge locks enforced</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-1">
          <span className="text-xs font-medium text-slate-400">Protected Fiduciary Records</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {totalProtectedRecords.toLocaleString()}
          </div>
          <div className="text-xs text-slate-400 pt-1">
            Exempt from automated deletion
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-1">
          <span className="text-xs font-medium text-slate-400">Hold-Overridden Registry Docs</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {registryEntries.filter(r => r.legal_hold_override).length} / {registryEntries.length}
          </div>
          <div className="text-xs text-emerald-400 flex items-center gap-1.5 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{blockedCyclesCount} purge cycles halted</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-1">
          <span className="text-xs font-medium text-slate-400">Released Historical Holds</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {holds.filter(h => h.status === 'RELEASED').length}
          </div>
          <div className="text-xs text-slate-400 pt-1">
            Preserved in audit registry
          </div>
        </div>
      </div>

      {/* Automatic Deletion Cycle Blocker Evaluator */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <FileWarning className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Retention Purge Cycle Gatekeeper</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Evaluate `scheduled_deletion_date`, permanent instrument locks, and active legal hold overrides before executing any purge batch.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-4">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Registry Document
            </label>
            <select
              value={selectedRecordId}
              onChange={e => handleSelectTarget(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {registryEntries.map(entry => (
                <option key={entry.id} value={entry.document_id}>
                  {entry.document_id} — {entry.title}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Custom Doc ID
            </label>
            <input
              type="text"
              placeholder="e.g. TAX-2019-01"
              value={customRecordId}
              onChange={e => setCustomRecordId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Document Type
            </label>
            <select
              value={selectedDocType}
              onChange={e => setSelectedDocType(e.target.value as RetentionDocumentType)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {(Object.keys(DOC_TYPE_LABELS) as RetentionDocumentType[]).map(dt => (
                <option key={dt} value={dt}>
                  {DOC_TYPE_LABELS[dt]}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Purge Check Date
            </label>
            <input
              type="date"
              value={simulationDate}
              onChange={e => setSimulationDate(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={evaluateDeletionCycle}
              className="w-full px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 text-amber-400" />
              <span>Test Purge</span>
            </button>
          </div>
        </div>

        {/* Latest Gatekeeper Decision Banner */}
        {latestCheck && (
          <div
            className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              latestCheck.outcome === 'BLOCKED_BY_LEGAL_HOLD'
                ? 'bg-rose-950/30 border-rose-800/70 text-rose-200'
                : latestCheck.outcome === 'ELIGIBLE_FOR_PURGE'
                  ? 'bg-emerald-950/30 border-emerald-800/70 text-emerald-200'
                  : 'bg-amber-950/20 border-amber-800/60 text-amber-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {latestCheck.outcome === 'BLOCKED_BY_LEGAL_HOLD' ? (
                <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              ) : latestCheck.outcome === 'ELIGIBLE_FOR_PURGE' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="text-sm font-semibold flex flex-wrap items-center gap-2">
                  <span>
                    {latestCheck.outcome === 'BLOCKED_BY_LEGAL_HOLD'
                      ? 'Automatic Deletion Blocked (Legal Hold Override)'
                      : latestCheck.outcome === 'PERMANENT_RETENTION'
                        ? 'Permanent Retention Lock'
                        : latestCheck.outcome === 'SCHEDULED'
                          ? 'Retained Until Scheduled Deletion Date'
                          : 'Eligible for Scheduled Disposition'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-xs">{latestCheck.recordId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-xs tabular-nums">
                    scheduled_deletion_date: {latestCheck.scheduledDeletionDate ?? 'NULL (Permanent)'}
                  </span>
                </div>
                <p className="text-xs text-slate-300">{latestCheck.reason}</p>
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
              {new Date(latestCheck.checkedAt).toLocaleTimeString()}
            </div>
          </div>
        )}

        {/* Recent Evaluation History */}
        <div className="border-t border-slate-800 pt-4">
          <div className="text-xs font-semibold text-slate-400 mb-2">
            Recent Purge Cycle Evaluations
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Record ID</th>
                  <th className="py-2 pr-4 font-medium">Document Type</th>
                  <th className="py-2 pr-4 font-medium">Scheduled Deletion</th>
                  <th className="py-2 pr-4 font-medium">Gatekeeper Outcome</th>
                  <th className="py-2 font-medium">Blocking Hold(s)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {purgeLog.slice(0, 5).map(entry => (
                  <tr key={entry.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(entry.checkedAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-slate-200 whitespace-nowrap">
                      {entry.recordId}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300 whitespace-nowrap">
                      {entry.documentType}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {entry.scheduledDeletionDate ?? 'Permanent'}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      {entry.outcome === 'BLOCKED_BY_LEGAL_HOLD' ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-400 font-semibold">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Blocked (Hold Override)</span>
                        </span>
                      ) : entry.outcome === 'PERMANENT_RETENTION' ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-400 font-semibold">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Permanent</span>
                        </span>
                      ) : entry.outcome === 'SCHEDULED' ? (
                        <span className="inline-flex items-center gap-1.5 text-sky-400 font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Retained</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Purge Permitted</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 font-mono text-amber-300">
                      {entry.blockingHoldIds.length > 0 ? entry.blockingHoldIds.join(', ') : 'None'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-3 rounded-xl">
        <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'All Holds' },
              { id: 'ACTIVE', label: 'Active' },
              { id: 'PENDING_RELEASE', label: 'Pending Release' },
              { id: 'RELEASED', label: 'Released' }
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search hold ID, matter, custodian, or record..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Legal Holds Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        {loadingHolds ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map(row => (
              <div key={row} className="h-11 bg-slate-800/60 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredHolds.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Database className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-white">
              {holds.length === 0
                ? 'No legal holds stored in Firestore yet'
                : 'No legal holds match your filter'}
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {holds.length === 0
                ? 'Issue a new legal hold directive or initialize sample preservation directives in Firestore.'
                : 'Adjust your search terms or status filter, or issue a new legal hold directive to lock fiduciary records.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              {holds.length === 0 && user && (
                <button
                  onClick={handleSeedDefaultHolds}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Initialize Sample Holds
                </button>
              )}
              {holds.length > 0 && (
                <button
                  onClick={() => {
                    setStatusFilter('ALL');
                    setSearchTerm('');
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Reset Filters
                </button>
              )}
              <button
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                Issue Legal Hold
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950/60 border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Hold &amp; Matter</th>
                  <th className="py-3 px-4 font-medium">Trigger &amp; Custodian</th>
                  <th className="py-3 px-4 font-medium">Protected Scopes</th>
                  <th className="py-3 px-4 font-medium text-right">Records</th>
                  <th className="py-3 px-4 font-medium">Effective / Review</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-sm">
                {filteredHolds.map(hold => (
                  <tr key={hold.id} className="hover:bg-slate-800/40 transition-colors align-top">
                    <td className="py-3.5 px-4 space-y-1">
                      <div className="font-semibold text-white">{hold.matterTitle}</div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {hold.id} <span aria-hidden="true">·</span> {hold.caseReference}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 space-y-1">
                      <div className="text-slate-200 text-xs font-medium">
                        {TRIGGER_LABELS[hold.trigger]}
                      </div>
                      <div className="text-xs text-slate-400">
                        {hold.custodian}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300 max-w-xs">
                      {hold.scopes.map(s => DOMAIN_LABELS[s]).join(' · ')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                      {hold.protectedRecordCount}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap space-y-0.5">
                      <div>Start: {hold.effectiveAt}</div>
                      <div className="text-slate-400">Review: {hold.reviewDate}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {hold.status === 'ACTIVE' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Active Hold</span>
                        </span>
                      )}
                      {hold.status === 'PENDING_RELEASE' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending Release</span>
                        </span>
                      )}
                      {hold.status === 'RELEASED' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Released</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => setInspectedHold(hold)}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Details</span>
                        </button>
                        {hold.status !== 'RELEASED' && (
                          <button
                            onClick={() => setReleaseTargetHold(hold)}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700 text-slate-200 hover:text-rose-200 text-xs font-medium rounded-md transition-colors cursor-pointer"
                          >
                            Release
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Document Retention Registry Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Document Retention Registry (`scheduled_deletion_date`)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Automated lifecycle rules compute `scheduled_deletion_date` per document class while active legal holds enforce immediate deletion overrides.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {registryEntries.length === 0 && user && (
              <button
                onClick={handleSeedRegistry}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Initialize Registry
              </button>
            )}
            <button
              onClick={() => setShowRegisterDocModal(true)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              Add Registry Document
            </button>
          </div>
        </div>

        {loadingRegistry ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map(row => (
              <div key={row} className="h-10 bg-slate-800/60 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : registryEntries.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Database className="w-7 h-7 text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-white">
              No documents registered in Firestore retention registry yet
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Initialize the baseline fiduciary document registry or register a document to track `scheduled_deletion_date` and legal hold overrides.
            </p>
            <div className="flex justify-center gap-3 pt-1">
              {user && (
                <button
                  onClick={handleSeedRegistry}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Initialize Registry
                </button>
              )}
              <button
                onClick={() => setShowRegisterDocModal(true)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                Register Document
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950/60 border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Document &amp; ID</th>
                  <th className="py-3 px-4 font-medium">Classification</th>
                  <th className="py-3 px-4 font-medium">Policy Code</th>
                  <th className="py-3 px-4 font-medium">Effective Date</th>
                  <th className="py-3 px-4 font-medium">scheduled_deletion_date</th>
                  <th className="py-3 px-4 font-medium">Hold Override</th>
                  <th className="py-3 px-4 font-medium text-right">Disposition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-xs">
                {registryEntries.map(entry => {
                  const disposition = RetentionPolicyEngine.evaluateDisposition(
                    entry,
                    holds,
                    simulationDate
                  );
                  return (
                    <tr key={entry.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white text-sm">{entry.title}</div>
                        <div className="font-mono text-slate-400 tabular-nums">{entry.document_id}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {entry.document_type}
                      </td>
                      <td className="py-3 px-4 font-mono text-amber-300 whitespace-nowrap">
                        {entry.policy_code}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {entry.effective_date}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        {entry.scheduled_deletion_date ? (
                          <span className="text-slate-100 font-semibold">
                            {entry.scheduled_deletion_date}
                          </span>
                        ) : (
                          <span className="text-amber-400 font-semibold">NULL (Permanent)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {entry.legal_hold_override ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-rose-400">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>HOLD OVERRIDE ({entry.blocking_hold_ids.join(', ')})</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Nominal (No Hold)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold whitespace-nowrap">
                        {disposition.outcome === 'BLOCKED_BY_LEGAL_HOLD' && (
                          <span className="text-rose-400">Blocked</span>
                        )}
                        {disposition.outcome === 'PERMANENT_RETENTION' && (
                          <span className="text-amber-400">Permanent</span>
                        )}
                        {disposition.outcome === 'SCHEDULED' && (
                          <span className="text-sky-400">Retained</span>
                        )}
                        {disposition.outcome === 'ELIGIBLE_FOR_PURGE' && (
                          <span className="text-emerald-400">Eligible</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inspect Hold Details Modal */}
      {inspectedHold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <div className="text-xs font-mono text-amber-400">{inspectedHold.id}</div>
                <h3 className="text-lg font-bold text-white">{inspectedHold.matterTitle}</h3>
              </div>
              <button
                onClick={() => setInspectedHold(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close hold details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Case / Authority Reference</span>
                  <span className="text-white font-mono">{inspectedHold.caseReference}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Issuing Authority</span>
                  <span className="text-white">{inspectedHold.issuingAuthority}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Designated Custodian</span>
                  <span className="text-white">{inspectedHold.custodian}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Trigger Classification</span>
                  <span className="text-white">{TRIGGER_LABELS[inspectedHold.trigger]}</span>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-4 space-y-2">
                <div className="text-xs font-semibold text-slate-300">Preservation Directive</div>
                <p className="text-xs text-slate-300 leading-relaxed bg-slate-950 p-3 rounded-lg border border-slate-800">
                  {inspectedHold.preservationDirective}
                </p>
              </div>

              <div className="border-t border-slate-800 pt-4 space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Protected Record Identifiers ({inspectedHold.coveredRecordIds.length})
                </div>
                <div className="text-xs font-mono text-amber-300 bg-slate-950 p-3 rounded-lg border border-slate-800">
                  {inspectedHold.coveredRecordIds.join(' · ')}
                </div>
              </div>

              {inspectedHold.status === 'RELEASED' && (
                <div className="border-t border-slate-800 pt-4 text-xs text-slate-400">
                  Released on <span className="font-mono text-slate-200">{inspectedHold.releasedAt}</span> via authorization{' '}
                  <span className="font-mono text-slate-200">{inspectedHold.releaseAuthorizationRef}</span>.
                </div>
              )}

              <div className="flex justify-end pt-3 border-t border-slate-800">
                <button
                  onClick={() => setInspectedHold(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Release Modal */}
      {releaseTargetHold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">Authorize Legal Hold Release</h3>
              <button
                onClick={() => setReleaseTargetHold(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Cancel release"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAuthorizeRelease} className="p-6 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Releasing hold <span className="font-mono text-amber-400">{releaseTargetHold.id}</span> ({releaseTargetHold.matterTitle}) restores scheduled retention lifecycle eligibility for {releaseTargetHold.protectedRecordCount} protected records.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Release Order / Counsel Authorization Reference
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. COURT-ORD-2026-1127"
                  value={releaseAuthRef}
                  onChange={e => setReleaseAuthRef(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReleaseTargetHold(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Confirm Release
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue New Legal Hold Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">Issue New Legal Hold Directive</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateHold} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Matter Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q4 Regulatory Audit Preservation"
                  value={newMatterTitle}
                  onChange={e => setNewMatterTitle(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Case / Docket Reference</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. DKT-2026-9910"
                    value={newCaseRef}
                    onChange={e => setNewCaseRef(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Trigger Type</label>
                  <select
                    value={newTrigger}
                    onChange={e => setNewTrigger(e.target.value as LegalHoldTrigger)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {(Object.keys(TRIGGER_LABELS) as LegalHoldTrigger[]).map(t => (
                      <option key={t} value={t}>
                        {TRIGGER_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Custodian</label>
                  <input
                    type="text"
                    required
                    value={newCustodian}
                    onChange={e => setNewCustodian(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Issuing Authority</label>
                  <input
                    type="text"
                    required
                    value={newAuthority}
                    onChange={e => setNewAuthority(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Protected Fiduciary Scopes
                </label>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(DOMAIN_LABELS) as RetentionDomain[]).map(domain => {
                    const checked = newScopes.includes(domain);
                    return (
                      <button
                        type="button"
                        key={domain}
                        onClick={() => handleToggleScope(domain)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {DOMAIN_LABELS[domain]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Specific Record IDs (comma-separated, optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. JE-2026-0092, EV-9910"
                  value={newRecordIds}
                  onChange={e => setNewRecordIds(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Preservation Directive
                </label>
                <textarea
                  rows={2}
                  placeholder="Document preservation instructions and legal scope..."
                  value={newDirective}
                  onChange={e => setNewDirective(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Activate Legal Hold
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Register Document in Retention Registry Modal */}
      {showRegisterDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">Register Document Lifecycle</h3>
              <button
                onClick={() => setShowRegisterDocModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close register document modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterDocument} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Document Identifier
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. TAX-2026-1041"
                  value={newRegDocId}
                  onChange={e => setNewRegDocId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. FY2026 Form 1041 Schedule K-1"
                  value={newRegTitle}
                  onChange={e => setNewRegTitle(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Document Type
                  </label>
                  <select
                    value={newRegDocType}
                    onChange={e => setNewRegDocType(e.target.value as RetentionDocumentType)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {(Object.keys(DOC_TYPE_LABELS) as RetentionDocumentType[]).map(dt => (
                      <option key={dt} value={dt}>
                        {DOC_TYPE_LABELS[dt]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Effective Date
                  </label>
                  <input
                    type="date"
                    required
                    value={newRegEffectiveDate}
                    onChange={e => setNewRegEffectiveDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Assigned Policy:</span>
                  <span className="font-mono text-amber-300">
                    {RetentionPolicyEngine.getRule(newRegDocType).policyCode}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Computed scheduled_deletion_date:</span>
                  <span className="font-mono text-white tabular-nums">
                    {(() => {
                      try {
                        return (
                          RetentionPolicyEngine.calculateScheduledDeletionDate(
                            newRegDocType,
                            newRegEffectiveDate
                          ) ?? 'NULL (Permanent)'
                        );
                      } catch {
                        return 'Invalid Date';
                      }
                    })()}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRegisterDocModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Save to Registry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Retention Lifecycle Rules Reference Modal */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                Retention Policy Engine — Statutory Lifecycle Rules
              </h3>
              <button
                onClick={() => setShowRulesModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close rules modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3 max-h-[75vh] overflow-y-auto">
              {RetentionPolicyEngine.listRules().map(rule => (
                <div
                  key={rule.policyCode}
                  className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold text-white flex items-center gap-2">
                      <span className="font-mono text-amber-300">{rule.policyCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rule.label}</span>
                    </div>
                    <div className="text-slate-400">{rule.statutoryBasis}</div>
                  </div>
                  <div className="font-mono text-slate-300 whitespace-nowrap">
                    {rule.isPermanent
                      ? 'Permanent (NULL)'
                      : rule.retentionYears
                        ? `+${rule.retentionYears} Years`
                        : `+${rule.retentionDays} Days`}
                  </div>
                </div>
              ))}
              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setShowRulesModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
