import React, { useState } from 'react';
import { 
  ShieldAlert, 
  AlertTriangle, 
  CheckCircle2, 
  Wrench, 
  BookOpen, 
  HelpCircle,
  FileCheck2
} from 'lucide-react';
import { ValidationError, TrustModel } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';

interface Props {
  trust: TrustModel;
  setTrust: React.Dispatch<React.SetStateAction<TrustModel>>;
  errors: ValidationError[];
  onProceedToDocument: () => void;
  activePillarFilter: 'ALL' | 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW';
  setActivePillarFilter: (filter: 'ALL' | 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW') => void;
}

export const RulesEngineAudit: React.FC<Props> = ({
  trust,
  setTrust,
  errors,
  onProceedToDocument,
  activePillarFilter,
  setActivePillarFilter
}) => {
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const stateProfile = STATE_STATUTORY_PROFILES[trust.governingLawState] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;

  const fatalErrors = errors.filter(e => e.severity === 'FATAL');
  const warningErrors = errors.filter(e => e.severity === 'WARNING');

  const filteredErrors = activePillarFilter === 'ALL'
    ? errors
    : errors.filter(e => e.pillar === activePillarFilter);

  const handleApplyFix = (err: ValidationError) => {
    if (err.code === 'DOCTRINE_OF_MERGER_VIOLATION') {
      // Add remainder beneficiary to break merger of legal and equitable title
      const newRemainderman = {
        id: `rem-${Date.now()}`,
        firstName: 'Living Descendants',
        lastName: 'Per Stirpes',
        role: 'REMAINDERMAN' as const,
        priority: 1,
        isCorporateEntity: false
      };
      setTrust(prev => ({
        ...prev,
        entities: [...prev.entities, newRemainderman]
      }));
    } else if (err.code === 'MISSING_SUCCESSION_PLAN') {
      const newSuccessor = {
        id: `succ-${Date.now()}`,
        firstName: 'First Fiduciary',
        lastName: 'Trust Company, N.A.',
        role: 'SUCCESSOR_TRUSTEE' as const,
        priority: 1,
        isCorporateEntity: true
      };
      setTrust(prev => ({
        ...prev,
        entities: [...prev.entities, newSuccessor]
      }));
    } else if (err.code === 'B2C_TAX_EXPOSURE') {
      setTrust(prev => ({
        ...prev,
        distributionRule: {
          ...prev.distributionRule,
          standard: 'HEMS'
        }
      }));
    } else if (err.code === 'RAP_VIOLATION_RISK') {
      setTrust(prev => ({
        ...prev,
        hasRAPTerminationClause: true
      }));
    } else if (err.code === 'MISSING_REMAINDER_BENEFICIARY') {
      setTrust(prev => ({
        ...prev,
        entities: [
          ...prev.entities,
          {
            id: `rem-${Date.now()}`,
            firstName: 'Living Descendants',
            lastName: 'Per Stirpes',
            role: 'REMAINDERMAN' as const,
            priority: 1,
            isCorporateEntity: false
          }
        ]
      }));
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto py-6 px-4">
      {/* Overview Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
                Pillars Audit &amp; Guardrail Verification
              </span>
              <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded border border-slate-700">
                {trust.isProfessionalDraft ? 'B2B Professional Mode' : 'B2C Consumer Mode'}
              </span>
            </div>
            <h2 className="text-base font-bold text-white mt-1">
              Dynamic Statutory Constraint &amp; Fiduciary Rules Engine
            </h2>
            <p className="text-xs text-slate-400">
              Interprets state statutes ({stateProfile.governingCodeName}), Rule Against Perpetuities, and ascertainable HEMS distribution standards.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {fatalErrors.length > 0 ? (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-bold">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span>{fatalErrors.length} Fatal Defect: Compilation Blocked</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Zero Fatal Defects: Ready to Compile</span>
              </div>
            )}
          </div>
        </div>

        {/* Pillar Filter Tabs */}
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400 font-medium mr-1">Filter by Pillar:</span>
          {(['ALL', 'LEGAL', 'ACCOUNTING', 'WORKFLOW'] as const).map(pillar => (
            <button
              key={pillar}
              type="button"
              onClick={() => setActivePillarFilter(pillar)}
              className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                activePillarFilter === pillar
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {pillar === 'ALL' ? 'All Pillars' : `${pillar} Engine`}
            </button>
          ))}
        </div>
      </div>

      {/* Errors & Active Rule Cards */}
      <div className="space-y-3">
        {filteredErrors.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">All Fiduciary Constraints Satisfied</h3>
            <p className="text-xs text-slate-400">
              No legal violations detected for {trust.name} under {stateProfile.name} law.
            </p>
          </div>
        ) : (
          filteredErrors.map((err) => {
            const isFatal = err.severity === 'FATAL';
            const isExpanded = expandedCode === err.code;

            return (
              <div
                key={err.code}
                className={`rounded-xl border p-4.5 transition-all shadow-sm ${
                  isFatal
                    ? 'bg-rose-950/20 border-rose-600/50'
                    : 'bg-amber-950/20 border-amber-600/50'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`p-2 rounded-lg mt-0.5 ${
                      isFatal ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'
                    }`}>
                      {isFatal ? <ShieldAlert className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase ${
                          isFatal
                            ? 'bg-rose-900/80 text-rose-200 border border-rose-700'
                            : 'bg-amber-900/80 text-amber-200 border border-amber-700'
                        }`}>
                          {err.severity} • {err.pillar}
                        </span>
                        <h3 className="text-sm font-bold text-white font-mono">
                          {err.code}
                        </h3>
                      </div>

                      <p className={`text-xs leading-relaxed ${isFatal ? 'text-rose-200 font-medium' : 'text-amber-200'}`}>
                        {err.message}
                      </p>

                      {err.suggestedFix && (
                        <div className="text-[11px] text-slate-400 font-mono pt-1">
                          Remediation: {err.suggestedFix}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-end gap-2 shrink-0 self-start">
                    {err.autoFixAvailable && (
                      <button
                        type="button"
                        onClick={() => handleApplyFix(err)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow transition-all ${
                          isFatal
                            ? 'bg-rose-500 hover:bg-rose-400 text-slate-950'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Auto-Fix Guardrail
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedCode(isExpanded ? null : err.code)}
                      className="text-[11px] text-slate-400 hover:text-slate-200 font-medium flex items-center gap-1"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      {isExpanded ? 'Hide Statutory Notes' : 'Statutory Basis'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3.5 pt-3.5 border-t border-slate-800 text-xs text-slate-300 space-y-2 bg-slate-950/60 p-3 rounded-lg">
                    <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5" />
                      Statutory Analysis &amp; Case Precedents:
                    </div>
                    {err.code === 'DOCTRINE_OF_MERGER_VIOLATION' && (
                      <div className="space-y-1 text-[11px] text-slate-300">
                        <p>
                          <strong>Restatement (Third) of Trusts § 69:</strong> If the sole trustee is also the sole beneficiary and no other beneficial interest exists, the legal title and equitable title merge into a fee simple estate. The trust terminates by operation of law because an individual cannot hold fiduciary obligations to themselves.
                        </p>
                      </div>
                    )}
                    {err.code === 'B2C_TAX_EXPOSURE' && (
                      <div className="space-y-1 text-[11px] text-slate-300">
                        <p>
                          <strong>Internal Revenue Code § 2041(b)(1)(A):</strong> Granting a beneficiary distribution power not limited by an ascertainable standard (Health, Education, Maintenance, Support - HEMS) creates a taxable General Power of Appointment, causing 100% of trust assets to be taxed in the beneficiary&apos;s personal estate.
                        </p>
                      </div>
                    )}
                    {err.code === 'RAP_VIOLATION_RISK' && (
                      <div className="space-y-1 text-[11px] text-slate-300">
                        <p>
                          <strong>Rule Against Perpetuities:</strong> In California (`Cal. Prob. Code § 21205`) and New York (`NY EPTL § 9-1.1`), irrevocable trusts that do not explicitly incorporate a savings clause risk automatic judicial termination if interests might vest beyond statutory limits.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Advance to Document Compiler Button */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-white">
            {fatalErrors.length > 0 
              ? 'Document Generation Blocked by Fiduciary Guardrails' 
              : 'Statutory Verification Complete: Document Ready to Assemble'}
          </h4>
          <p className="text-xs text-slate-400">
            {fatalErrors.length > 0
              ? 'Resolve the fatal defects above before generating the legal trust document.'
              : 'All statutory constraints (Merger, HEMS, RAP, and UPIA) have been satisfied.'}
          </p>
        </div>

        <button
          type="button"
          disabled={fatalErrors.length > 0}
          onClick={onProceedToDocument}
          className={`px-5 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 shadow-md transition-all ${
            fatalErrors.length > 0
              ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
              : 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          Compile Trust Declaration Document &rarr;
        </button>
      </div>
    </div>
  );
};
