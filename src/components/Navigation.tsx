import React from 'react';
import { 
  FileText, 
  ShieldAlert, 
  ScrollText, 
  Building2, 
  DollarSign, 
  Landmark,
  BadgeCheck,
  Database,
  Link2,
  Scale,
  CalendarClock,
  ClipboardList,
  LogIn,
  LogOut
} from 'lucide-react';
import { TenantMode } from '../types/trust';
import { useFirebase } from '../contexts/FirebaseContext';

export type ActiveTab = 
  | 'INTAKE' 
  | 'RULES_ENGINE' 
  | 'DOCUMENT_COMPILER' 
  | 'FUNDING_MODULE' 
  | 'ACCOUNTING_LEDGER' 
  | 'PORTFOLIO_HOLDINGS'
  | 'SCHEMA_VIEWER' 
  | 'AUDIT_LOGS'
  | 'LEGAL_HOLDS'
  | 'ACCOUNTING_PERIODS'
  | 'COMPONENT_MANIFEST';

interface Props {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  fatalCount: number;
  warningCount: number;
  tenantMode: TenantMode;
  isExecuted: boolean;
  onOpenTestRunner?: () => void;
  onOpenPlaid?: () => void;
  onOpenVelocity?: () => void;
  onOpenSpecialty?: () => void;
  onOpenBilling?: () => void;
  onOpenTelemetry?: () => void;
  onOpenKeyRotation?: () => void;
  onOpenApiDocs?: () => void;
}

export const Navigation: React.FC<Props> = ({
  activeTab,
  setActiveTab,
  fatalCount,
  warningCount,
  tenantMode,
  isExecuted,
  onOpenTestRunner,
  onOpenPlaid,
  onOpenVelocity,
  onOpenSpecialty,
  onOpenBilling,
  onOpenTelemetry,
  onOpenKeyRotation,
  onOpenApiDocs
}) => {
  const isB2B = tenantMode === 'B2B_PROFESSIONAL';
  const { user, authReady, isSigningIn, signInWithGoogle, signOutUser } = useFirebase();

  const steps: { id: ActiveTab; label: string; sub: string; icon: React.ReactNode; badge?: React.ReactNode }[] = [
    {
      id: 'INTAKE',
      label: '1. Intake Interview',
      sub: isB2B ? 'Lawyer Override Portal' : 'Guided Questionnaire',
      icon: <FileText className="w-4 h-4" />
    },
    {
      id: 'RULES_ENGINE',
      label: '2. Rules Engine',
      sub: 'Merger, RAP & HEMS',
      icon: <ShieldAlert className="w-4 h-4" />,
      badge: fatalCount > 0 ? (
        <span className="bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
          {fatalCount}
        </span>
      ) : warningCount > 0 ? (
        <span className="bg-amber-500 text-slate-950 text-[10px] font-bold px-1.5 py-0.2 rounded-full">
          {warningCount}
        </span>
      ) : (
        <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" />
      )
    },
    {
      id: 'DOCUMENT_COMPILER',
      label: '3. Document Compiler',
      sub: isB2B ? 'Editable Word (.docx)' : 'Sealed Court PDF',
      icon: <ScrollText className="w-4 h-4" />,
      badge: isExecuted ? (
        <span className="bg-emerald-500 text-slate-950 text-[10px] font-bold px-1.5 py-0.2 rounded-full">
          SIGNED
        </span>
      ) : undefined
    },
    {
      id: 'FUNDING_MODULE',
      label: '4. Trust Funding & Cert',
      sub: 'UTC § 1013 & Deeds',
      icon: <Building2 className="w-4 h-4" />
    },
    {
      id: 'ACCOUNTING_LEDGER',
      label: '5. UFIPA Accounting',
      sub: 'Split-Ledger & Court NFAS',
      icon: <DollarSign className="w-4 h-4" />
    },
    {
      id: 'PORTFOLIO_HOLDINGS',
      label: '6. Portfolio & UPIA',
      sub: 'Stocks, Metals & Tax Lots',
      icon: <Database className="w-4 h-4 text-emerald-400" />
    },
    {
      id: 'SCHEMA_VIEWER',
      label: '7. PostgreSQL Schema',
      sub: 'Relational Model & SQL',
      icon: <Database className="w-4 h-4" />
    },
    {
      id: 'AUDIT_LOGS',
      label: '8. Audit Hash Chain',
      sub: 'SHA-256 Court Logs',
      icon: <Link2 className="w-4 h-4" />
    },
    {
      id: 'LEGAL_HOLDS',
      label: '9. Legal Holds',
      sub: 'Retention & Purge Locks',
      icon: <Scale className="w-4 h-4 text-amber-400" />
    },
    {
      id: 'ACCOUNTING_PERIODS',
      label: '10. Accounting Periods',
      sub: 'FND-14 Close & Reopen',
      icon: <CalendarClock className="w-4 h-4 text-amber-400" />
    },
    {
      id: 'COMPONENT_MANIFEST',
      label: '11. Backend Manifest',
      sub: 'FND-01..06 Triage & Tests',
      icon: <ClipboardList className="w-4 h-4 text-emerald-400" />
    }
  ];

  return (
    <header className="bg-slate-950 border-b border-slate-800 sticky top-0 z-30 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between py-3 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-slate-950 font-serif font-black shadow-lg shadow-amber-500/20">
              <Landmark className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white font-serif">
                  The Fiduciary Core
                </h1>
                <span className={`text-[10px] font-mono tracking-wider uppercase px-2 py-0.5 rounded border ${
                  isB2B 
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
                    : 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                }`}>
                  {isB2B ? 'B2B Professional Mode' : 'B2C Consumer Mode'}
                </span>
                <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                  UTC • UPIA • UFIPA • NFAS
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden md:block">
                Statutory Trust Creation, Ascertainable Guardrails, PostgreSQL Schema &amp; Cryptographic Audit Chain
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right text-xs hidden sm:block">
              <div className="flex items-center justify-end gap-1.5 font-mono text-[11px]">
                <span className="text-slate-400">Execution Status:</span>
                {isExecuted ? (
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <BadgeCheck className="w-3.5 h-3.5" /> Executed &amp; Sealed
                  </span>
                ) : (
                  <span className="text-amber-400 font-medium">In Drafting</span>
                )}
              </div>
              <div className="text-slate-500 text-[10px]">
                Application-Layer Encryption (ALE) Active
              </div>
            </div>

            {authReady && (
              user ? (
                <div className="flex items-center gap-2.5 pl-3 border-l border-slate-800">
                  {user.photoURL && (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User avatar'}
                      className="w-7 h-7 rounded-full border border-slate-700 object-cover"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="hidden md:block text-left">
                    <div className="text-xs font-medium text-white truncate max-w-[140px]">
                      {user.displayName || user.email || 'Signed In'}
                    </div>
                    <div className="text-[10px] text-emerald-400">Firestore Synced</div>
                  </div>
                  <button
                    onClick={signOutUser}
                    className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    title="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <button
                  onClick={signInWithGoogle}
                  disabled={isSigningIn}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Operational Workflow Sequence Bar */}
        <nav className="flex space-x-1 overflow-x-auto py-2 scrollbar-thin scrollbar-thumb-slate-700">
          {steps.map((step) => {
            const isActive = activeTab === step.id;
            return (
              <button
                key={step.id}
                onClick={() => setActiveTab(step.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all border ${
                  isActive
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 shadow-sm'
                    : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                }`}
              >
                <span className={isActive ? 'text-amber-400' : 'text-slate-500'}>
                  {step.icon}
                </span>
                <div className="text-left">
                  <div className="flex items-center gap-1.5">
                    <span>{step.label}</span>
                    {step.badge}
                  </div>
                  <div className="text-[10px] text-slate-500 font-normal">
                    {step.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
