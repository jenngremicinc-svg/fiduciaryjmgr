import React from 'react';
import { Tenant } from '../types';
import { 
  ShieldCheck, 
  Building2, 
  Wallet, 
  FileText, 
  GitBranch, 
  Activity, 
  Lock, 
  CheckCircle2, 
  Sparkles,
  PlusCircle,
  RefreshCw
} from 'lucide-react';

interface HeaderProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  tenants: Tenant[];
  currentTenantId: string;
  setCurrentTenantId: (id: string) => void;
  onOpenNewTransaction: () => void;
  onOpenVerifyIntegrity: () => void;
  onOpenAiAdvisor: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  setCurrentTab,
  tenants,
  currentTenantId,
  setCurrentTenantId,
  onOpenNewTransaction,
  onOpenVerifyIntegrity,
  onOpenAiAdvisor
}) => {
  const currentTenant = tenants.find(t => t.id === currentTenantId) || tenants[0];

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Activity },
    { id: 'ledger', label: 'Double-Entry Ledger', icon: Wallet },
    { id: 'workflows', label: 'Transaction Workflows & SoD', icon: GitBranch },
    { id: 'audit', label: 'Cryptographic Audit Log', icon: Lock },
    { id: 'tenants', label: 'Tenants & RBAC', icon: Building2 },
    { id: 'compliance', label: 'DBF-INS-58 Controls', icon: ShieldCheck }
  ];

  return (
    <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-30 shadow-xl">
      {/* Top Bar Banner */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Title */}
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <ShieldCheck className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-300 bg-clip-text text-transparent">
                  Fiduciary Core
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-medium">
                  DBF-INS-58 Verified
                </span>
              </div>
              <p className="text-xs text-slate-400">Agent Wallet Governance & Cryptographic Ledger</p>
            </div>
          </div>

          {/* Tenant Selector & Environment */}
          <div className="flex items-center space-x-4">
            <div className="hidden md:flex items-center space-x-2 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
              <span className="text-xs text-slate-400 font-medium">Tenant:</span>
              <select
                value={currentTenantId}
                onChange={(e) => setCurrentTenantId(e.target.value)}
                className="bg-transparent text-sm font-semibold text-cyan-300 focus:outline-none cursor-pointer"
              >
                {tenants.map(t => (
                  <option key={t.id} value={t.id} className="bg-slate-900 text-white">
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex items-center space-x-2">
              <button
                onClick={onOpenAiAdvisor}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-medium rounded-lg shadow-md transition-all cursor-pointer"
                title="AI Governance Advisor"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">AI Governance</span>
              </button>

              <button
                onClick={onOpenVerifyIntegrity}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-medium rounded-lg transition-all cursor-pointer"
                title="Run cryptographic hash check & ledger balancing"
              >
                <RefreshCw className="h-3.5 w-3.5 animate-spin-slow" />
                <span className="hidden sm:inline">Verify Invariants</span>
              </button>

              <button
                onClick={onOpenNewTransaction}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold rounded-lg shadow-lg shadow-cyan-600/20 transition-all cursor-pointer"
              >
                <PlusCircle className="h-4 w-4" />
                <span>New Intent / Entry</span>
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex space-x-1 overflow-x-auto py-2 border-t border-slate-800/80">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setCurrentTab(item.id)}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-cyan-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
