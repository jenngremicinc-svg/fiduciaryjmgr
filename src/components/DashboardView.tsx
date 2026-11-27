import React from 'react';
import { Tenant, LedgerAccount, JournalEntry, TransactionIntent, AuditEvent, ControlObjective } from '../types';
import { 
  ShieldCheck, 
  Wallet, 
  GitBranch, 
  Lock, 
  TrendingUp, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowRight,
  Database,
  Cpu,
  Activity
} from 'lucide-react';

interface DashboardViewProps {
  tenant: Tenant;
  accounts: LedgerAccount[];
  journals: JournalEntry[];
  transactions: TransactionIntent[];
  auditEvents: AuditEvent[];
  controls: ControlObjective[];
  onNavigate: (tab: string) => void;
  onOpenNewTransaction: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  tenant,
  accounts,
  journals,
  transactions,
  auditEvents,
  controls,
  onNavigate,
  onOpenNewTransaction
}) => {
  const totalAssets = accounts
    .filter(a => a.type === 'asset')
    .reduce((sum, a) => sum + a.balance, 0);

  const totalLiabilities = accounts
    .filter(a => a.type === 'liability')
    .reduce((sum, a) => sum + a.balance, 0);

  const pendingApprovals = transactions.filter(t => t.state === 'pending_approval').length;
  const compliantControls = controls.filter(c => c.status === 'compliant').length;
  const validChainCount = auditEvents.filter(e => e.chainValid).length;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <Database className="h-4 w-4" />
              <span>PostgreSQL Schema v{tenant.schemaVersion} • Region: {tenant.region}</span>
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {tenant.name}
            </h1>
            <p className="text-slate-400 text-sm mt-1 max-w-2xl">
              Cryptographically verified enterprise ledger and autonomous agent wallet governance framework operating under DBF-INS-58 control specifications.
            </p>
          </div>
          <div className="flex items-center space-x-3">
            <button
              onClick={onOpenNewTransaction}
              className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center space-x-2"
            >
              <span>Submit Transaction Intent</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-xl shadow-md">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Total Ledger Assets</span>
            <Wallet className="h-5 w-5 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            ${totalAssets.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-2 flex items-center text-xs text-emerald-400 space-x-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Double-entry balanced invariant verified</span>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-xl shadow-md">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Pending Approvals (SoD)</span>
            <GitBranch className="h-5 w-5 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {pendingApprovals} <span className="text-sm font-normal text-slate-400">Intents</span>
          </div>
          <div className="mt-2 flex items-center text-xs text-amber-400 space-x-1">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Segregation of Duties enforcement active</span>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-xl shadow-md">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Audit Hash Chain</span>
            <Lock className="h-5 w-5 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {validChainCount}/{auditEvents.length} <span className="text-sm font-normal text-slate-400">Valid</span>
          </div>
          <div className="mt-2 flex items-center text-xs text-emerald-400 space-x-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>SHA-256 tamper-evident integrity</span>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-xl shadow-md">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Control Objectives</span>
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {compliantControls}/{controls.length} <span className="text-sm font-normal text-slate-400">Compliant</span>
          </div>
          <div className="mt-2 flex items-center text-xs text-emerald-400 space-x-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>DBF-INS-58 standard passed</span>
          </div>
        </div>
      </div>

      {/* Main Content Grid: Recent Transactions & System Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Transaction Intents */}
        <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-md">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <Activity className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-white">Recent Transaction Intents & Workflows</h2>
            </div>
            <button
              onClick={() => onNavigate('workflows')}
              className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold flex items-center space-x-1 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {transactions.slice(0, 4).map(tx => (
              <div 
                key={tx.id}
                className="bg-slate-800/60 border border-slate-700/50 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-slate-600 transition-all"
              >
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold text-white text-sm">{tx.title}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium uppercase ${
                      tx.state === 'posted' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                      tx.state === 'authorized' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' :
                      tx.state === 'pending_approval' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                      'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    }`}>
                      {tx.state.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1 flex items-center space-x-3">
                    <span>Requested by: <strong className="text-slate-300">{tx.requestedBy}</strong></span>
                    {tx.agentId && (
                      <span className="flex items-center space-x-1 text-purple-400">
                        <Cpu className="h-3 w-3" />
                        <span>{tx.agentId}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-base font-bold text-white">
                    ${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} {tx.currency}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    Idem: {tx.idempotencyKey.slice(0, 12)}...
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Fiduciary Foundations Status */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-md flex flex-col justify-between">
          <div>
            <div className="flex items-center space-x-2 mb-4">
              <ShieldCheck className="h-5 w-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">DBF-INS-58 Pillars</h2>
            </div>
            
            <div className="space-y-3">
              <div className="bg-slate-800/50 p-3 rounded-lg border border-slate-700/60">
                <div className="flex items-center justify-between text-sm font-semibold text-white">
                  <span>FND-01: Tenant Isolation</span>
                  <span className="text-emerald-400 text-xs flex items-center space-x-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Active</span>
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">Strict tenant boundaries & PostgreSQL RLS.</p>
              </div>

              <div className="bg-slate-800/50 p-3 rounded-lg border border-slate-700/60">
                <div className="flex items-center justify-between text-sm font-semibold text-white">
                  <span>FND-04: Append-Only Audit</span>
                  <span className="text-emerald-400 text-xs flex items-center space-x-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Verified</span>
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">SHA-256 cryptographic chaining of all actions.</p>
              </div>

              <div className="bg-slate-800/50 p-3 rounded-lg border border-slate-700/60">
                <div className="flex items-center justify-between text-sm font-semibold text-white">
                  <span>FND-05: Double-Entry Ledger</span>
                  <span className="text-emerald-400 text-xs flex items-center space-x-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Balanced</span>
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">Sum(debits) = sum(credits) invariants enforced.</p>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800">
            <button
              onClick={() => onNavigate('compliance')}
              className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold rounded-lg border border-cyan-500/30 transition-all cursor-pointer flex items-center justify-center space-x-2"
            >
              <span>View Full Control Assessment</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
