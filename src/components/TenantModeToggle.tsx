import React from 'react';
import { User, Briefcase, ShieldAlert, Sparkles, Lock, Unlock } from 'lucide-react';
import { TenantMode } from '../types/trust';

interface Props {
  tenantMode: TenantMode;
  setTenantMode: (mode: TenantMode) => void;
}

export const TenantModeToggle: React.FC<Props> = ({ tenantMode, setTenantMode }) => {
  const isB2B = tenantMode === 'B2B_PROFESSIONAL';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
      <div className="flex items-center gap-3">
        <div className={`p-2.5 rounded-lg border transition-colors ${
          isB2B 
            ? 'bg-amber-500/15 border-amber-500/40 text-amber-400' 
            : 'bg-blue-500/15 border-blue-500/40 text-blue-400'
        }`}>
          {isB2B ? <Briefcase className="w-5 h-5" /> : <User className="w-5 h-5" />}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
              Tenant Architecture Mode:
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded font-mono uppercase ${
              isB2B 
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
            }`}>
              {isB2B ? 'B2B Law Firm & Wealth Portal' : 'B2C Retail Consumer'}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {isB2B 
              ? 'Unlocked: Custom clauses, corporate trustee sequencing, soft succession warnings, and editable Word (.docx) synthesis.'
              : 'Locked Guardrails: Strict HEMS standardization, auto-populated statutory powers, hard block on missing successors, immutable PDF output.'}
          </p>
        </div>
      </div>

      <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800 self-stretch sm:self-auto shrink-0">
        <button
          type="button"
          onClick={() => setTenantMode('B2C_CONSUMER')}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
            !isB2B
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          B2C Consumer
        </button>

        <button
          type="button"
          onClick={() => setTenantMode('B2B_PROFESSIONAL')}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
            isB2B
              ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Unlock className="w-3.5 h-3.5" />
          B2B Professional
        </button>
      </div>
    </div>
  );
};
