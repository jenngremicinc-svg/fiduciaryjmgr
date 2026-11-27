import React, { useState } from 'react';
import { TransactionIntent } from '../types';
import { GitBranch, CheckCircle2, AlertTriangle, XCircle, ShieldCheck, Cpu, ArrowRight, UserCheck } from 'lucide-react';

interface WorkflowsViewProps {
  transactions: TransactionIntent[];
  onApproveTransaction: (txId: string) => void;
  onRejectTransaction: (txId: string) => void;
  onOpenNewTransaction: () => void;
}

export const WorkflowsView: React.FC<WorkflowsViewProps> = ({
  transactions,
  onApproveTransaction,
  onRejectTransaction,
  onOpenNewTransaction
}) => {
  const [filterState, setFilterState] = useState<string>('all');

  const filteredTransactions = transactions.filter(tx => {
    if (filterState === 'all') return true;
    return tx.state === filterState;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <GitBranch className="h-4 w-4" />
            <span>Transaction State Machine & SoD (FND-06)</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Transaction Workflows & Approvals</h1>
          <p className="text-slate-400 text-sm mt-1">
            Governs multi-step execution, segregation of duties (SoD), policy evaluation, and cryptographic signing before ledger posting.
          </p>
        </div>

        <button
          onClick={onOpenNewTransaction}
          className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center space-x-2 self-start md:self-auto"
        >
          <span>New Transaction Intent</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* State Filter Buttons */}
      <div className="flex flex-wrap gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        {['all', 'pending_approval', 'authorized', 'posted', 'rejected'].map((state) => (
          <button
            key={state}
            onClick={() => setFilterState(state)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
              filterState === state
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 shadow'
                : 'text-slate-400 hover:text-white bg-slate-800/40'
            }`}
          >
            {state.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Transactions List */}
      <div className="space-y-4">
        {filteredTransactions.map(tx => (
          <div key={tx.id} className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-3">
                  <span className="font-mono text-cyan-400 text-xs font-bold">{tx.id}</span>
                  <h3 className="text-lg font-bold text-white">{tx.title}</h3>
                  <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                    tx.state === 'posted' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                    tx.state === 'authorized' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' :
                    tx.state === 'pending_approval' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                    'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  }`}>
                    {tx.state.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-1 flex items-center space-x-4">
                  <span>Requested by: <strong className="text-slate-300">{tx.requestedBy}</strong></span>
                  {tx.agentId && (
                    <span className="flex items-center space-x-1 text-purple-400">
                      <Cpu className="h-3.5 w-3.5" />
                      <span>{tx.agentId}</span>
                    </span>
                  )}
                  <span>Created: {new Date(tx.createdAt).toLocaleString()}</span>
                </div>
              </div>

              <div className="text-right">
                <div className="text-2xl font-bold text-white">
                  ${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} {tx.currency}
                </div>
                <div className="text-xs text-slate-400 font-mono">Idem: {tx.idempotencyKey}</div>
              </div>
            </div>

            {/* Accounts & Compliance Checks */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
              <div>
                <span className="text-xs text-slate-500 uppercase font-semibold">Source Account</span>
                <div className="text-sm font-medium text-slate-200 mt-0.5">{tx.sourceAccount}</div>
              </div>
              <div>
                <span className="text-xs text-slate-500 uppercase font-semibold">Destination / Counterparty</span>
                <div className="text-sm font-medium text-slate-200 mt-0.5">{tx.destinationAccount}</div>
              </div>
              <div>
                <span className="text-xs text-slate-500 uppercase font-semibold">Governance & SoD Status</span>
                <div className="flex items-center space-x-3 mt-1">
                  <span className={`text-xs flex items-center space-x-1 ${tx.sodVerified ? 'text-emerald-400' : 'text-rose-400'}`}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>SoD: {tx.sodVerified ? 'Passed' : 'Failed'}</span>
                  </span>
                  <span className={`text-xs flex items-center space-x-1 ${tx.policyCheckPassed ? 'text-emerald-400' : 'text-rose-400'}`}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Policy: {tx.policyCheckPassed ? 'Valid' : 'Blocked'}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Approvers & Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2">
              <div className="text-xs text-slate-400">
                Approvals: <strong className="text-white">{tx.currentApprovals.length}</strong> / {tx.requiredApproversCount} required
                {tx.currentApprovals.length > 0 && (
                  <span className="ml-2 text-slate-300">({tx.currentApprovals.join(', ')})</span>
                )}
              </div>

              {tx.state === 'pending_approval' && (
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => onRejectTransaction(tx.id)}
                    className="px-3.5 py-1.5 bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/30 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center space-x-1.5"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Reject Intent</span>
                  </button>
                  <button
                    onClick={() => onApproveTransaction(tx.id)}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-lg shadow-emerald-600/20 transition-all cursor-pointer flex items-center space-x-1.5"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Approve & Authorize</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
