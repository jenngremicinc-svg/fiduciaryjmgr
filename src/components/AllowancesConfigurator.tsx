import React, { useState } from 'react';
import { 
  Key, 
  ShieldCheck, 
  AlertTriangle, 
  CheckCircle2, 
  Percent, 
  Coins, 
  FileText, 
  HelpCircle,
  ArrowRight,
  RotateCw,
  Lock,
  Unlock,
  Scale
} from 'lucide-react';
import { TrustModel, TrustAllowanceModel, AllowanceType } from '../types/trust';
import { AllowanceEnforcementEngine, WithdrawalValidationResult } from '../services/AllowanceEnforcementEngine';

interface Props {
  trust: TrustModel;
  setTrust: React.Dispatch<React.SetStateAction<TrustModel>>;
}

const ALLOWANCE_DEFINITIONS: {
  type: AllowanceType;
  title: string;
  badge: string;
  statute: string;
  description: string;
  defaultPct?: number;
  hasPercentageInput?: boolean;
  b2bOnly?: boolean;
}[] = [
  {
    type: 'PRINCIPAL_INVASION',
    title: '5-and-5 Principal Withdrawal Rights',
    badge: 'IRC § 2041(b)(2) SAFE HARBOR',
    statute: 'IRC § 2041(b)(2) & IRC § 2514(e)',
    description: 'Empowers the beneficiary to demand up to the greater of $5,000 or 5% of trust principal annually without triggering adverse gift tax or general power of appointment inclusion.',
    defaultPct: 5.0,
    hasPercentageInput: true
  },
  {
    type: 'DECANTING_POWER',
    title: 'Fiduciary Decanting Authority',
    badge: 'UNIFORM TRUST DECANTING ACT',
    statute: 'UTC § 816 & State Decanting Acts (e.g., NV NRS 163.556, CA Prob. Code § 19501)',
    description: 'Grants the trustee statutory power to distribute trust corpus into a modern successor trust to capture updated state tax benefits, asset protection, or administrative flexibilities.',
    b2bOnly: false
  },
  {
    type: 'TRUSTEE_COMPENSATION',
    title: 'Statutory Fiduciary Fee Disbursements',
    badge: 'UFIPA § 501 / § 502 MANDATE',
    statute: 'UTC § 708 & Uniform Fiduciary Income and Principal Act',
    description: 'Permits the automated accounting ledger to disburse reasonable annual fiduciary fees directly from trust assets, split strictly 50% to Principal and 50% to Income.',
    b2bOnly: false
  },
  {
    type: 'UNITRUST_CONVERSION',
    title: 'Total Return Unitrust Conversion Option',
    badge: 'UFIPA TOTAL RETURN REGIME',
    statute: 'Treas. Reg. § 1.643(b)-1 & State Total Return Statutes',
    description: 'Empowers the trustee to convert a traditional net-income distribution regime into a smooth annual unitrust payout (3% to 5%) without breaching impartiality rules.',
    defaultPct: 4.0,
    hasPercentageInput: true,
    b2bOnly: true
  },
  {
    type: 'LOAN_ALLOWANCE',
    title: 'Beneficiary Secured Loan Authority',
    badge: 'UTC § 816(18) FIDUCIARY LENDING',
    statute: 'Uniform Trust Code § 816(18)',
    description: 'Permits the trustee to extend commercial or low-interest secured loans to a beneficiary from trust principal, preserving corpus while unlocking liquidity.',
    b2bOnly: true
  }
];

export const AllowancesConfigurator: React.FC<Props> = ({ trust, setTrust }) => {
  const isB2B = trust.isProfessionalDraft;
  const allowances = trust.allowances || AllowanceEnforcementEngine.getDefaultAllowances(trust.id);

  // Withdrawal Simulation Test State
  const [testAmount, setTestAmount] = useState<string>('75000');
  const [testCorpus, setTestCorpus] = useState<string>('1000000');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<WithdrawalValidationResult | null>(null);

  const handleToggleAllowance = (type: AllowanceType) => {
    const updated = allowances.map(a => {
      if (a.type === type) {
        return { ...a, isEnabled: !a.isEnabled };
      }
      return a;
    });

    setTrust(prev => ({ ...prev, allowances: updated }));
  };

  const handlePercentageChange = (type: AllowanceType, value: number) => {
    const clamped = Math.max(1, Math.min(20, value));
    const updated = allowances.map(a => {
      if (a.type === type) {
        return { ...a, maxAnnualPercentage: clamped };
      }
      return a;
    });

    setTrust(prev => ({ ...prev, allowances: updated }));
  };

  const handleTestWithdrawal = async () => {
    setIsValidating(true);
    const amount = parseFloat(testAmount) || 0;
    const corpus = parseFloat(testCorpus) || 1000000;

    const res = await AllowanceEnforcementEngine.validateWithdrawalAttempt({
      trustId: trust.id,
      requestedAmount: amount,
      currentCorpusValue: corpus,
      allowances
    });

    setValidationResult(res);
    setIsValidating(false);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Key className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-base text-white">Statutory Fiduciary Allowances</h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
              UTC &amp; IRC § 2041
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Configure executable powers granted to the Trustee. Controls document assembly text and live ledger withdrawal limits.
          </p>
        </div>

        <div className="text-right">
          <span className="text-xs text-slate-400 font-mono">
            Active Allowances: <span className="text-amber-400 font-bold">{allowances.filter(a => a.isEnabled).length}</span> / {allowances.length}
          </span>
        </div>
      </div>

      {/* Allowances Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ALLOWANCE_DEFINITIONS.map(def => {
          const allowance = allowances.find(a => a.type === def.type) || {
            id: `temp-${def.type}`,
            trustId: trust.id,
            type: def.type,
            isEnabled: false,
            maxAnnualPercentage: def.defaultPct || null,
            requiresAdverseConsent: false,
            createdAt: new Date().toISOString()
          };

          const isLockedForB2C = def.b2bOnly && !isB2B;

          return (
            <div
              key={def.type}
              className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                isLockedForB2C
                  ? 'bg-slate-950/40 border-slate-800/60 opacity-60'
                  : allowance.isEnabled
                  ? 'bg-amber-500/5 border-amber-500/40 shadow-sm'
                  : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-100">{def.title}</span>
                      {isLockedForB2C && (
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                          B2B Pro Only
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-amber-400/90 block mt-0.5">
                      {def.badge}
                    </span>
                  </div>

                  <button
                    disabled={isLockedForB2C}
                    onClick={() => handleToggleAllowance(def.type)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      allowance.isEnabled ? 'bg-amber-500' : 'bg-slate-700'
                    } ${isLockedForB2C ? 'cursor-not-allowed opacity-40' : ''}`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                        allowance.isEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  {def.description}
                </p>

                <div className="text-[10px] font-mono text-slate-500">
                  Authority: {def.statute}
                </div>
              </div>

              {/* Variable Ceiling Slider for Principal Invasion */}
              {def.hasPercentageInput && allowance.isEnabled && (
                <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">Annual Cap Percentage:</span>
                    <span className="font-mono font-bold text-amber-400">
                      {allowance.maxAnnualPercentage || 5.0}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    step="0.5"
                    value={allowance.maxAnnualPercentage || 5.0}
                    onChange={(e) => handlePercentageChange(def.type, parseFloat(e.target.value))}
                    className="w-full accent-amber-500 bg-slate-800 h-1.5 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                    <span>1% (Conservative)</span>
                    <span>5% (IRS § 2041 Safe Harbor)</span>
                    <span>10% (Broad Discretion)</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Interactive Withdrawal Validation Simulator */}
      <div className="bg-slate-950 rounded-xl border border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-emerald-400" />
            <h4 className="font-bold text-sm text-white">Live Allowance Withdrawal Interceptor</h4>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            AllowanceEnforcementEngine.validateWithdrawalAttempt()
          </span>
        </div>

        <p className="text-xs text-slate-400">
          Simulate a beneficiary withdrawal request to test automated fiduciary interception against the active 5-and-5 allowance ceiling:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10px] text-slate-400 font-mono uppercase block mb-1">
              Current Trust Corpus Value ($)
            </label>
            <input
              type="number"
              value={testCorpus}
              onChange={(e) => setTestCorpus(e.target.value)}
              className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200 text-xs font-mono"
            />
          </div>

          <div>
            <label className="text-[10px] text-slate-400 font-mono uppercase block mb-1">
              Requested Beneficiary Withdrawal ($)
            </label>
            <input
              type="number"
              value={testAmount}
              onChange={(e) => setTestAmount(e.target.value)}
              className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200 text-xs font-mono"
            />
          </div>

          <div className="flex items-end">
            <button
              onClick={handleTestWithdrawal}
              disabled={isValidating}
              className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs transition-all shadow flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isValidating ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>Run Fiduciary Guard Check</span>
            </button>
          </div>
        </div>

        {/* Validation Result Box */}
        {validationResult && (
          <div className={`p-4 rounded-xl border text-xs space-y-1.5 animate-in fade-in duration-200 ${
            validationResult.isAllowed
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-200'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                {validationResult.isAllowed ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>WITHDRAWAL PERMITTED &amp; RATIFIED</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                    <span>FIDUCIARY INTERCEPTION: TRANSACTION BLOCKED</span>
                  </>
                )}
              </div>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-black/40">
                {validationResult.statutoryBasis}
              </span>
            </div>

            {validationResult.errorMessage ? (
              <p className="text-slate-300 leading-relaxed font-sans text-xs">
                {validationResult.errorMessage}
              </p>
            ) : (
              <p className="text-slate-300 leading-relaxed font-sans text-xs">
                The requested withdrawal of ${parseFloat(testAmount).toLocaleString()} is within the statutory 5-and-5 allowance ceiling (${validationResult.calculatedCeiling?.toLocaleString()}). The withdrawal can be executed without triggering adverse federal estate or gift tax inclusion.
              </p>
            )}
          </div>
        )}
      </div>

    </div>
  );
};
