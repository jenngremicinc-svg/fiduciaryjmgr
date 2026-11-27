/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-14 Accounting Periods, Close Procedures & Reopen Governance
 * File: src/components/AccountingPeriodManager.tsx
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Search,
  RotateCcw,
  ShieldCheck,
  FileCheck2,
  X,
  Eye,
  LogIn,
  Database
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useFirebase } from '../contexts/FirebaseContext';

export type PeriodStatus =
  | 'OPEN'
  | 'CLOSING'
  | 'CLOSED'
  | 'LOCKED'
  | 'REOPEN_REQUESTED'
  | 'REOPENED'
  | 'FINALIZED';

export type AccountingBasis = 'ACCRUAL' | 'CASH' | 'MODIFIED_CASH' | 'FIDUCIARY_UFIPA';

export interface AccountingPeriodItem {
  id: string;
  ownerId: string;
  periodCode: string;
  name: string;
  accountingBasis: AccountingBasis;
  startDate: string;
  endDate: string;
  status: PeriodStatus;
  reconciliationCompleted: boolean;
  unresolvedExceptionsCount: number;
  closeInitiatedBy?: string;
  closeApprovedBy?: string;
  reopenJustification?: string;
  reopenRequestedBy?: string;
  reopenApprovedBy?: string;
  reopenCount: number;
  snapshotHash?: string;
}

export interface ReopenRequestItem {
  id: string;
  periodId: string;
  ownerId: string;
  requestedBy: string;
  justification: string;
  affectedReports: string[];
  decision: 'PENDING' | 'APPROVED' | 'DENIED';
  reviewedBy?: string;
  createdAtLabel?: string;
}

const BASIS_LABELS: Record<AccountingBasis, string> = {
  FIDUCIARY_UFIPA: 'Fiduciary UFIPA',
  ACCRUAL: 'Accrual',
  CASH: 'Cash Basis',
  MODIFIED_CASH: 'Modified Cash'
};

const STATUS_LABELS: Record<PeriodStatus, string> = {
  OPEN: 'Open',
  CLOSING: 'Closing',
  CLOSED: 'Closed',
  LOCKED: 'Locked',
  REOPEN_REQUESTED: 'Reopen Requested',
  REOPENED: 'Reopened',
  FINALIZED: 'Finalized'
};

const REPORT_CATALOG_OPTIONS = [
  'Trial Balance',
  'Statement of Financial Position',
  'Income & Expense Statement',
  'Cash Flow Statement',
  'Bank Reconciliation Report',
  'Beneficiary Statement'
];

const INITIAL_SAMPLE_PERIODS: AccountingPeriodItem[] = [
  {
    id: 'FY2026-Q4',
    ownerId: 'local-preview',
    periodCode: 'FY2026-Q4',
    name: 'Q4 2026 Fiduciary Reporting Period',
    accountingBasis: 'FIDUCIARY_UFIPA',
    startDate: '2026-10-01',
    endDate: '2026-12-31',
    status: 'OPEN',
    reconciliationCompleted: false,
    unresolvedExceptionsCount: 1,
    reopenCount: 0
  },
  {
    id: 'FY2026-Q3',
    ownerId: 'local-preview',
    periodCode: 'FY2026-Q3',
    name: 'Q3 2026 Fiduciary Reporting Period',
    accountingBasis: 'FIDUCIARY_UFIPA',
    startDate: '2026-07-01',
    endDate: '2026-09-30',
    status: 'LOCKED',
    reconciliationCompleted: true,
    unresolvedExceptionsCount: 0,
    closeInitiatedBy: 'Sarah Chen, CPA',
    closeApprovedBy: 'Marcus Vance, Esq.',
    reopenCount: 0,
    snapshotHash: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
  },
  {
    id: 'FY2026-Q2',
    ownerId: 'local-preview',
    periodCode: 'FY2026-Q2',
    name: 'Q2 2026 Fiduciary Reporting Period',
    accountingBasis: 'FIDUCIARY_UFIPA',
    startDate: '2026-04-01',
    endDate: '2026-06-30',
    status: 'FINALIZED',
    reconciliationCompleted: true,
    unresolvedExceptionsCount: 0,
    closeInitiatedBy: 'Sarah Chen, CPA',
    closeApprovedBy: 'Marcus Vance, Esq.',
    reopenCount: 0,
    snapshotHash: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a'
  }
];

async function computeSnapshotDigest(period: AccountingPeriodItem): Promise<string> {
  const payload = `${period.periodCode}|${period.startDate}|${period.endDate}|${period.accountingBasis}|${period.reopenCount}|${Date.now()}`;
  const buf = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export const AccountingPeriodManager: React.FC = () => {
  const { user, authReady, signInWithGoogle, isSigningIn } = useFirebase();

  const [periods, setPeriods] = useState<AccountingPeriodItem[]>(INITIAL_SAMPLE_PERIODS);
  const [loadingPeriods, setLoadingPeriods] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PeriodStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Create period modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [periodCode, setPeriodCode] = useState('');
  const [periodName, setPeriodName] = useState('');
  const [accountingBasis, setAccountingBasis] = useState<AccountingBasis>('FIDUCIARY_UFIPA');
  const [startDate, setStartDate] = useState('2027-01-01');
  const [endDate, setEndDate] = useState('2027-03-31');

  // Reopen request modal
  const [reopenTarget, setReopenTarget] = useState<AccountingPeriodItem | null>(null);
  const [reopenJustification, setReopenJustification] = useState('');
  const [selectedAffectedReports, setSelectedAffectedReports] = useState<string[]>([
    'Trial Balance',
    'Income & Expense Statement'
  ]);

  // Period inspection drawer
  const [inspectedPeriod, setInspectedPeriod] = useState<AccountingPeriodItem | null>(null);
  const [reopenHistory, setReopenHistory] = useState<ReopenRequestItem[]>([]);

  // Subscribe to Firestore accountingPeriods when authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setPeriods(INITIAL_SAMPLE_PERIODS);
      setLoadingPeriods(false);
      return;
    }

    setLoadingPeriods(true);
    const periodsQuery = query(
      collection(db, 'accountingPeriods'),
      where('ownerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      periodsQuery,
      snapshot => {
        const items: AccountingPeriodItem[] = snapshot.docs.map(docSnap => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(data.ownerId || user.uid),
            periodCode: String(data.periodCode || docSnap.id),
            name: String(data.name || ''),
            accountingBasis: (data.accountingBasis as AccountingBasis) || 'FIDUCIARY_UFIPA',
            startDate: String(data.startDate || ''),
            endDate: String(data.endDate || ''),
            status: (data.status as PeriodStatus) || 'OPEN',
            reconciliationCompleted: Boolean(data.reconciliationCompleted),
            unresolvedExceptionsCount: Number(data.unresolvedExceptionsCount ?? 0),
            closeInitiatedBy: data.closeInitiatedBy ? String(data.closeInitiatedBy) : undefined,
            closeApprovedBy: data.closeApprovedBy ? String(data.closeApprovedBy) : undefined,
            reopenJustification: data.reopenJustification ? String(data.reopenJustification) : undefined,
            reopenRequestedBy: data.reopenRequestedBy ? String(data.reopenRequestedBy) : undefined,
            reopenApprovedBy: data.reopenApprovedBy ? String(data.reopenApprovedBy) : undefined,
            reopenCount: Number(data.reopenCount ?? 0),
            snapshotHash: data.snapshotHash ? String(data.snapshotHash) : undefined
          };
        });
        items.sort((a, b) => b.startDate.localeCompare(a.startDate));
        setPeriods(items);
        setLoadingPeriods(false);
      },
      error => {
        setLoadingPeriods(false);
        handleFirestoreError(error, OperationType.LIST, 'accountingPeriods');
      }
    );

    return () => unsubscribe();
  }, [authReady, user]);

  // Subscribe to reopenRequests subcollection for inspected period when signed in
  useEffect(() => {
    if (!user || !inspectedPeriod) {
      setReopenHistory([]);
      return;
    }

    const reqQuery = query(
      collection(db, 'accountingPeriods', inspectedPeriod.id, 'reopenRequests'),
      where('ownerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      reqQuery,
      snapshot => {
        const list: ReopenRequestItem[] = snapshot.docs.map(d => {
          const data = d.data();
          return {
            id: d.id,
            periodId: String(data.periodId || inspectedPeriod.id),
            ownerId: String(data.ownerId || user.uid),
            requestedBy: String(data.requestedBy || ''),
            justification: String(data.justification || ''),
            affectedReports: Array.isArray(data.affectedReports) ? data.affectedReports.map(String) : [],
            decision: (data.decision as 'PENDING' | 'APPROVED' | 'DENIED') || 'PENDING',
            reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined
          };
        });
        setReopenHistory(list);
      },
      error => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `accountingPeriods/${inspectedPeriod.id}/reopenRequests`
        );
      }
    );

    return () => unsubscribe();
  }, [user, inspectedPeriod]);

  const filteredPeriods = useMemo(() => {
    return periods.filter(p => {
      const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
      const q = searchTerm.trim().toLowerCase();
      if (!q) return matchesStatus;
      const matchesSearch =
        p.periodCode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.accountingBasis.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [periods, statusFilter, searchTerm]);

  const counts = useMemo(() => {
    return {
      open: periods.filter(p => p.status === 'OPEN' || p.status === 'REOPENED').length,
      closing: periods.filter(p => p.status === 'CLOSING').length,
      lockedOrClosed: periods.filter(p => p.status === 'CLOSED' || p.status === 'LOCKED').length,
      reopenRequested: periods.filter(p => p.status === 'REOPEN_REQUESTED').length,
      finalized: periods.filter(p => p.status === 'FINALIZED').length
    };
  }, [periods]);

  const handleSeedDefaultPeriods = async () => {
    if (!user) return;
    setActionError(null);
    for (const sample of INITIAL_SAMPLE_PERIODS) {
      const periodRef = doc(db, 'accountingPeriods', sample.id);
      const basePayload: Record<string, unknown> = {
        id: sample.id,
        ownerId: user.uid,
        periodCode: sample.periodCode,
        name: sample.name,
        accountingBasis: sample.accountingBasis,
        startDate: sample.startDate,
        endDate: sample.endDate,
        status: 'OPEN',
        reconciliationCompleted: sample.reconciliationCompleted,
        unresolvedExceptionsCount: sample.unresolvedExceptionsCount,
        reopenCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      try {
        await setDoc(periodRef, basePayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `accountingPeriods/${sample.id}`);
      }
    }
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const sanitizedCode = periodCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
    if (sanitizedCode.length < 2 || sanitizedCode.length > 32) {
      setActionError('Period code must be 2–32 alphanumeric, underscore, or hyphen characters.');
      return;
    }
    if (periodName.trim().length < 3 || periodName.trim().length > 120) {
      setActionError('Period name must be between 3 and 120 characters.');
      return;
    }
    if (startDate > endDate) {
      setActionError('Start date must precede or equal end date.');
      return;
    }

    const newId = `${sanitizedCode}-${Date.now().toString().slice(-4)}`.slice(0, 64);

    if (user) {
      const periodRef = doc(db, 'accountingPeriods', newId);
      try {
        await setDoc(periodRef, {
          id: newId,
          ownerId: user.uid,
          periodCode: sanitizedCode,
          name: periodName.trim().slice(0, 120),
          accountingBasis,
          startDate,
          endDate,
          status: 'OPEN',
          reconciliationCompleted: false,
          unresolvedExceptionsCount: 0,
          reopenCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `accountingPeriods/${newId}`);
      }
    } else {
      const created: AccountingPeriodItem = {
        id: newId,
        ownerId: 'local-preview',
        periodCode: sanitizedCode,
        name: periodName.trim(),
        accountingBasis,
        startDate,
        endDate,
        status: 'OPEN',
        reconciliationCompleted: false,
        unresolvedExceptionsCount: 0,
        reopenCount: 0
      };
      setPeriods(prev => [created, ...prev]);
    }

    setShowCreateModal(false);
    setPeriodCode('');
    setPeriodName('');
  };

  const handleToggleReconciliation = async (period: AccountingPeriodItem) => {
    setActionError(null);
    if (period.status !== 'OPEN' && period.status !== 'REOPENED') return;

    const nextReconciled = !period.reconciliationCompleted;
    const nextExceptions = nextReconciled ? 0 : period.unresolvedExceptionsCount;

    if (user) {
      try {
        await updateDoc(doc(db, 'accountingPeriods', period.id), {
          reconciliationCompleted: nextReconciled,
          unresolvedExceptionsCount: nextExceptions,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `accountingPeriods/${period.id}`);
      }
    } else {
      setPeriods(prev =>
        prev.map(p =>
          p.id === period.id
            ? {
                ...p,
                reconciliationCompleted: nextReconciled,
                unresolvedExceptionsCount: nextExceptions
              }
            : p
        )
      );
    }
  };

  const handleInitiateClose = async (period: AccountingPeriodItem) => {
    setActionError(null);
    const actor = (user?.displayName || 'Finance Operator').slice(0, 120);

    if (user) {
      try {
        await updateDoc(doc(db, 'accountingPeriods', period.id), {
          status: 'CLOSING',
          closeInitiatedBy: actor,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `accountingPeriods/${period.id}`);
      }
    } else {
      setPeriods(prev =>
        prev.map(p =>
          p.id === period.id ? { ...p, status: 'CLOSING', closeInitiatedBy: actor } : p
        )
      );
    }
  };

  const handleApproveClose = async (period: AccountingPeriodItem) => {
    setActionError(null);
    if (!period.reconciliationCompleted || period.unresolvedExceptionsCount > 0) {
      setActionError(
        `Cannot close ${period.periodCode}: Reconciliation must be complete with 0 unresolved exceptions (FND-14 Close Gate).`
      );
      return;
    }

    const approver = (user?.displayName || 'Authorized Close Approver').slice(0, 120);
    const digest = await computeSnapshotDigest(period);

    if (user) {
      try {
        await updateDoc(doc(db, 'accountingPeriods', period.id), {
          status: 'CLOSED',
          closeApprovedBy: approver,
          snapshotHash: digest,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `accountingPeriods/${period.id}`);
      }
    } else {
      setPeriods(prev =>
        prev.map(p =>
          p.id === period.id
            ? { ...p, status: 'CLOSED', closeApprovedBy: approver, snapshotHash: digest }
            : p
        )
      );
    }
  };

  const handleAdvanceLockOrFinalize = async (
    period: AccountingPeriodItem,
    targetStatus: 'LOCKED' | 'FINALIZED'
  ) => {
    setActionError(null);
    const digest = period.snapshotHash || (await computeSnapshotDigest(period));

    if (user) {
      try {
        await updateDoc(doc(db, 'accountingPeriods', period.id), {
          status: targetStatus,
          snapshotHash: digest,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `accountingPeriods/${period.id}`);
      }
    } else {
      setPeriods(prev =>
        prev.map(p =>
          p.id === period.id ? { ...p, status: targetStatus, snapshotHash: digest } : p
        )
      );
    }
  };

  const handleToggleAffectedReport = (report: string) => {
    setSelectedAffectedReports(prev =>
      prev.includes(report) ? prev.filter(r => r !== report) : [...prev, report]
    );
  };

  const handleSubmitReopenRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenTarget) return;
    setActionError(null);

    const trimmedReason = reopenJustification.trim();
    if (trimmedReason.length < 10 || trimmedReason.length > 1000) {
      setActionError('Documented justification must be between 10 and 1000 characters.');
      return;
    }
    if (selectedAffectedReports.length === 0) {
      setActionError('Select at least one affected financial report before requesting reopening.');
      return;
    }

    const requester = (user?.displayName || 'Fiduciary Controller').slice(0, 120);
    const reqId = `REQ-${Date.now().toString().slice(-6)}`;

    if (user) {
      try {
        await updateDoc(doc(db, 'accountingPeriods', reopenTarget.id), {
          status: 'REOPEN_REQUESTED',
          reopenJustification: trimmedReason,
          reopenRequestedBy: requester,
          updatedAt: serverTimestamp()
        });

        await setDoc(
          doc(db, 'accountingPeriods', reopenTarget.id, 'reopenRequests', reqId),
          {
            id: reqId,
            periodId: reopenTarget.id,
            ownerId: user.uid,
            requestedBy: requester,
            justification: trimmedReason,
            affectedReports: selectedAffectedReports.slice(0, 10),
            decision: 'PENDING',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          }
        );
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `accountingPeriods/${reopenTarget.id}`
        );
      }
    } else {
      setPeriods(prev =>
        prev.map(p =>
          p.id === reopenTarget.id
            ? {
                ...p,
                status: 'REOPEN_REQUESTED',
                reopenJustification: trimmedReason,
                reopenRequestedBy: requester
              }
            : p
        )
      );
    }

    setReopenTarget(null);
    setReopenJustification('');
  };

  const handleResolveReopenRequest = async (
    period: AccountingPeriodItem,
    approve: boolean
  ) => {
    setActionError(null);
    const reviewer = (user?.displayName || 'Independent Approver').slice(0, 120);

    if (user) {
      try {
        await updateDoc(doc(db, 'accountingPeriods', period.id), approve
          ? {
              status: 'REOPENED',
              reopenApprovedBy: reviewer,
              reopenCount: period.reopenCount + 1,
              updatedAt: serverTimestamp()
            }
          : {
              status: 'LOCKED',
              reopenApprovedBy: reviewer,
              updatedAt: serverTimestamp()
            });

        const reqSnapshot = await getDocs(
          query(
            collection(db, 'accountingPeriods', period.id, 'reopenRequests'),
            where('ownerId', '==', user.uid)
          )
        );
        const pendingDocs = reqSnapshot.docs.filter(d => d.data().decision === 'PENDING');
        for (const reqDoc of pendingDocs) {
          await updateDoc(reqDoc.ref, {
            decision: approve ? 'APPROVED' : 'DENIED',
            reviewedBy: reviewer,
            updatedAt: serverTimestamp()
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `accountingPeriods/${period.id}`);
      }
    } else {
      setPeriods(prev =>
        prev.map(p =>
          p.id === period.id
            ? approve
              ? {
                  ...p,
                  status: 'REOPENED',
                  reopenApprovedBy: reviewer,
                  reopenCount: p.reopenCount + 1
                }
              : {
                  ...p,
                  status: 'LOCKED',
                  reopenApprovedBy: reviewer
                }
            : p
        )
      );
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-6 px-4 sm:px-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
            <CalendarClock className="w-4 h-4 shrink-0" />
            <span>Close Procedures &amp; Reporting Governance</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-400">
              {user ? 'Synced with Firestore' : 'Local Preview Mode'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Accounting Period Lifecycle Manager
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Manage financial reporting periods from open posting through reconciliation close, strict lock, finalization, and audited reopening requests.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start md:self-auto shrink-0">
          {!user && (
            <button
              onClick={signInWithGoogle}
              disabled={isSigningIn}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap"
            >
              <LogIn className="w-4 h-4 text-amber-400" />
              <span>{isSigningIn ? 'Signing in...' : 'Sign in to Sync'}</span>
            </button>
          )}
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Period</span>
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {actionError && (
        <div className="bg-rose-950/40 border border-rose-800/70 rounded-xl p-4 flex items-center justify-between gap-3 text-sm text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            onClick={() => setActionError(null)}
            className="text-rose-300 hover:text-white p-1 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs font-medium text-slate-400">Open / Reopened</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">{counts.open}</div>
          <div className="text-xs text-emerald-400">Posting permitted</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs font-medium text-slate-400">Closing Underway</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">{counts.closing}</div>
          <div className="text-xs text-amber-400">Checklist &amp; reconciliation</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs font-medium text-slate-400">Closed / Locked</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {counts.lockedOrClosed}
          </div>
          <div className="text-xs text-slate-400">Posting restricted</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs font-medium text-slate-400">Reopen Requests</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {counts.reopenRequested}
          </div>
          <div className="text-xs text-amber-400">Awaiting review</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1 col-span-2 lg:col-span-1">
          <span className="text-xs font-medium text-slate-400">Finalized Periods</span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {counts.finalized}
          </div>
          <div className="text-xs text-slate-400">Immutable archive</div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-3 rounded-xl">
        <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'OPEN', label: 'Open' },
              { id: 'CLOSING', label: 'Closing' },
              { id: 'CLOSED', label: 'Closed' },
              { id: 'LOCKED', label: 'Locked' },
              { id: 'REOPEN_REQUESTED', label: 'Reopen Requested' },
              { id: 'REOPENED', label: 'Reopened' },
              { id: 'FINALIZED', label: 'Finalized' }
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

        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search period code or name..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Periods Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        {loadingPeriods ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map(row => (
              <div
                key={row}
                className="h-11 bg-slate-800/60 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : filteredPeriods.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Database className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-white">
              {periods.length === 0
                ? 'No accounting periods recorded yet'
                : 'No accounting periods match your filter'}
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {periods.length === 0
                ? 'Create your first controlled accounting period or initialize baseline quarterly fiduciary periods in Firestore.'
                : 'Adjust your search query or status filter to view other accounting periods.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              {periods.length === 0 && user && (
                <button
                  onClick={handleSeedDefaultPeriods}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Initialize Quarterly Periods
                </button>
              )}
              {periods.length > 0 && (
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
                Create Period
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950/60 border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Period</th>
                  <th className="py-3 px-4 font-medium">Date Range</th>
                  <th className="py-3 px-4 font-medium">Accounting Basis</th>
                  <th className="py-3 px-4 font-medium">Close Readiness</th>
                  <th className="py-3 px-4 font-medium">Lifecycle State</th>
                  <th className="py-3 px-4 font-medium text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-sm">
                {filteredPeriods.map(period => (
                  <tr key={period.id} className="hover:bg-slate-800/40 transition-colors align-top">
                    <td className="py-3.5 px-4 space-y-0.5">
                      <div className="font-semibold text-white">{period.name}</div>
                      <div className="text-xs font-mono text-slate-400 tabular-nums">
                        {period.periodCode}
                        {period.reopenCount > 0 && (
                          <span> · Reopened {period.reopenCount}x</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                      {period.startDate} to {period.endDate}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {BASIS_LABELS[period.accountingBasis]}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {period.reconciliationCompleted && period.unresolvedExceptionsCount === 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Reconciled</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>
                              {period.reconciliationCompleted
                                ? `${period.unresolvedExceptionsCount} exception(s)`
                                : 'Reconciliation pending'}
                            </span>
                          </span>
                        )}
                        {(period.status === 'OPEN' || period.status === 'REOPENED') && (
                          <button
                            onClick={() => handleToggleReconciliation(period)}
                            className="text-[11px] text-slate-400 hover:text-amber-300 underline cursor-pointer ml-1"
                          >
                            {period.reconciliationCompleted ? 'Mark Pending' : 'Verify Reconciled'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {period.status === 'OPEN' || period.status === 'REOPENED' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{STATUS_LABELS[period.status]}</span>
                        </span>
                      ) : period.status === 'CLOSING' || period.status === 'REOPEN_REQUESTED' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{STATUS_LABELS[period.status]}</span>
                        </span>
                      ) : period.status === 'FINALIZED' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{STATUS_LABELS[period.status]}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400">
                          <Lock className="w-3.5 h-3.5" />
                          <span>{STATUS_LABELS[period.status]}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => setInspectedPeriod(period)}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>

                        {(period.status === 'OPEN' || period.status === 'REOPENED') && (
                          <button
                            onClick={() => handleInitiateClose(period)}
                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                          >
                            Initiate Close
                          </button>
                        )}

                        {period.status === 'CLOSING' && (
                          <button
                            onClick={() => handleApproveClose(period)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>Approve Close</span>
                          </button>
                        )}

                        {period.status === 'CLOSED' && (
                          <>
                            <button
                              onClick={() => handleAdvanceLockOrFinalize(period, 'LOCKED')}
                              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
                            >
                              Lock Period
                            </button>
                            <button
                              onClick={() => setReopenTarget(period)}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-medium rounded-md transition-colors cursor-pointer"
                            >
                              Request Reopen
                            </button>
                          </>
                        )}

                        {period.status === 'LOCKED' && (
                          <>
                            <button
                              onClick={() => handleAdvanceLockOrFinalize(period, 'FINALIZED')}
                              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
                            >
                              Finalize
                            </button>
                            <button
                              onClick={() => setReopenTarget(period)}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-medium rounded-md transition-colors cursor-pointer"
                            >
                              Request Reopen
                            </button>
                          </>
                        )}

                        {period.status === 'REOPEN_REQUESTED' && (
                          <>
                            <button
                              onClick={() => handleResolveReopenRequest(period, true)}
                              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                            >
                              Approve Reopen
                            </button>
                            <button
                              onClick={() => handleResolveReopenRequest(period, false)}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-md transition-colors cursor-pointer"
                            >
                              Deny
                            </button>
                          </>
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

      {/* Create Period Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">Create Accounting Period</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePeriod} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Period Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. FY2027-Q1"
                  value={periodCode}
                  onChange={e => setPeriodCode(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Period Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q1 2027 Fiduciary Reporting Period"
                  value={periodName}
                  onChange={e => setPeriodName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Accounting Basis
                </label>
                <select
                  value={accountingBasis}
                  onChange={e => setAccountingBasis(e.target.value as AccountingBasis)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                >
                  {(Object.keys(BASIS_LABELS) as AccountingBasis[]).map(b => (
                    <option key={b} value={b}>
                      {BASIS_LABELS[b]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">End Date</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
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
                  Create Open Period
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reopen Request Modal (FND-14 §9) */}
      {reopenTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <div className="text-xs font-mono text-amber-400">{reopenTarget.periodCode}</div>
                <h3 className="text-base font-bold text-white">Request Period Reopening</h3>
              </div>
              <button
                onClick={() => setReopenTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReopenRequest} className="p-6 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Reopening a {STATUS_LABELS[reopenTarget.status].toLowerCase()} period requires documented justification, identification of affected financial reports, and independent approval prior to any adjusting journal entries.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Affected Financial Reports
                </label>
                <div className="flex flex-wrap gap-2">
                  {REPORT_CATALOG_OPTIONS.map(report => {
                    const selected = selectedAffectedReports.includes(report);
                    return (
                      <button
                        type="button"
                        key={report}
                        onClick={() => handleToggleAffectedReport(report)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {report}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Documented Justification (min 10 characters)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  maxLength={1000}
                  placeholder="Describe the material adjustment, tax restatement, or audit correction requiring reopening..."
                  value={reopenJustification}
                  onChange={e => setReopenJustification(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReopenTarget(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Submit Reopen Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Period Details Modal */}
      {inspectedPeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <div className="text-xs font-mono text-amber-400">{inspectedPeriod.periodCode}</div>
                <h3 className="text-lg font-bold text-white">{inspectedPeriod.name}</h3>
              </div>
              <button
                onClick={() => setInspectedPeriod(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Close inspection modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-slate-400 block">Lifecycle Status</span>
                  <span className="text-white font-semibold">{STATUS_LABELS[inspectedPeriod.status]}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Accounting Basis</span>
                  <span className="text-white">{BASIS_LABELS[inspectedPeriod.accountingBasis]}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Close Initiated By</span>
                  <span className="text-white">{inspectedPeriod.closeInitiatedBy || 'Not initiated'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Close Approved By</span>
                  <span className="text-white">{inspectedPeriod.closeApprovedBy || 'Pending approval'}</span>
                </div>
              </div>

              {inspectedPeriod.snapshotHash && (
                <div className="border-t border-slate-800 pt-4 space-y-1">
                  <span className="text-slate-400 block">Reporting Snapshot SHA-256 Digest</span>
                  <div className="font-mono text-emerald-300 bg-slate-950 p-2.5 rounded-lg border border-slate-800 break-all">
                    {inspectedPeriod.snapshotHash}
                  </div>
                </div>
              )}

              {inspectedPeriod.reopenJustification && (
                <div className="border-t border-slate-800 pt-4 space-y-1">
                  <span className="text-slate-400 block">Latest Reopen Justification</span>
                  <div className="text-slate-200 bg-slate-950 p-3 rounded-lg border border-slate-800">
                    {inspectedPeriod.reopenJustification}
                  </div>
                </div>
              )}

              {reopenHistory.length > 0 && (
                <div className="border-t border-slate-800 pt-4 space-y-2">
                  <span className="text-slate-400 block font-semibold">
                    Stored Reopen Governance Log ({reopenHistory.length})
                  </span>
                  <div className="space-y-2">
                    {reopenHistory.map(req => (
                      <div key={req.id} className="bg-slate-950 p-3 rounded-lg border border-slate-800 space-y-1">
                        <div className="flex items-center justify-between text-slate-300">
                          <span className="font-mono">{req.id}</span>
                          <span className="font-semibold text-amber-300">{req.decision}</span>
                        </div>
                        <p className="text-slate-300">{req.justification}</p>
                        <div className="text-slate-500">
                          Reports: {req.affectedReports.join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-3 border-t border-slate-800">
                <button
                  onClick={() => setInspectedPeriod(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg cursor-pointer"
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
