import React from 'react';
import { Scale, BookOpen, Layers, ShieldCheck, AlertTriangle } from 'lucide-react';
import { ValidationError } from '../types/trust';

interface Props {
  errors: ValidationError[];
  onSelectPillarFilter?: (pillar: 'ALL' | 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW') => void;
  activePillarFilter?: 'ALL' | 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW';
}

export const PillarPillHeader: React.FC<Props> = ({
  errors,
  onSelectPillarFilter,
  activePillarFilter = 'ALL'
}) => {
  const fatalCount = errors.filter(i => i.severity === 'FATAL').length;
  const warningCount = errors.filter(i => i.severity === 'WARNING').length;

  const legalIssues = errors.filter(i => i.pillar === 'LEGAL');
  const accountingIssues = errors.filter(i => i.pillar === 'ACCOUNTING');
  const workflowIssues = errors.filter(i => i.pillar === 'WORKFLOW');

  const getPillarStatus = (pillarIssues: ValidationError[]) => {
    if (pillarIssues.some(i => i.severity === 'FATAL')) return 'error';
    if (pillarIssues.some(i => i.severity === 'WARNING')) return 'warning';
    return 'ok';
  };

  return (
    <div className="bg-slate-900 border-b border-slate-800 text-slate-100 py-3.5 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-400">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-400 font-mono">
                  Architectural Pillars
                </span>
                <span className="text-xs bg-slate-800 text-slate-400 px-2 py-0.5 rounded border border-slate-700">
                  Fiduciary Guardrail Engine
                </span>
              </div>
              <h2 className="text-sm font-semibold text-slate-200">
                Triple-Pillar Statutory Compliance Engine
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {fatalCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/20 text-rose-400 border border-rose-500/40 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                {fatalCount} Fatal Fiduciary Defect{fatalCount > 1 ? 's' : ''}
              </span>
            ) : warningCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/20 text-amber-400 border border-amber-500/40 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                {warningCount} Caution Flag{warningCount > 1 ? 's' : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                All 3 Pillars Validated
              </span>
            )}
          </div>
        </div>

        {/* 3 Pillars Visual Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          {/* Pillar 1: Legal */}
          <div 
            onClick={() => onSelectPillarFilter?.('LEGAL')}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              activePillarFilter === 'LEGAL'
                ? 'bg-slate-800/90 border-amber-400 ring-1 ring-amber-400'
                : 'bg-slate-850/60 border-slate-700/80 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-amber-400" />
                1. LEGAL ENGINE
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                getPillarStatus(legalIssues) === 'error'
                  ? 'bg-rose-950 text-rose-400 border border-rose-800'
                  : getPillarStatus(legalIssues) === 'warning'
                  ? 'bg-amber-950 text-amber-400 border border-amber-800'
                  : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              }`}>
                {getPillarStatus(legalIssues) === 'error' ? 'BLOCKED' : getPillarStatus(legalIssues) === 'warning' ? 'REVIEW' : 'COMPLIANT'}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 space-y-0.5">
              <p>• UPIA Modern Portfolio Standard</p>
              <p>• State-Specific Statutory Powers</p>
              <p>• Statutory RAP Termination Calculator</p>
            </div>
          </div>

          {/* Pillar 2: Accounting */}
          <div 
            onClick={() => onSelectPillarFilter?.('ACCOUNTING')}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              activePillarFilter === 'ACCOUNTING'
                ? 'bg-slate-800/90 border-blue-400 ring-1 ring-blue-400'
                : 'bg-slate-850/60 border-slate-700/80 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-blue-400" />
                2. ACCOUNTING BASE
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                getPillarStatus(accountingIssues) === 'error'
                  ? 'bg-rose-950 text-rose-400 border border-rose-800'
                  : getPillarStatus(accountingIssues) === 'warning'
                  ? 'bg-amber-950 text-amber-400 border border-amber-800'
                  : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              }`}>
                ACTIVE
              </span>
            </div>
            <div className="text-[11px] text-slate-400 space-y-0.5">
              <p>• UFIPA Dual Sub-Ledgers (Principal vs Income)</p>
              <p>• 50/50 Fiduciary Fee Allocation Rule</p>
              <p>• Court NFAS Schedules A–F Exporter</p>
            </div>
          </div>

          {/* Pillar 3: Workflow */}
          <div 
            onClick={() => onSelectPillarFilter?.('WORKFLOW')}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              activePillarFilter === 'WORKFLOW'
                ? 'bg-slate-800/90 border-purple-400 ring-1 ring-purple-400'
                : 'bg-slate-850/60 border-slate-700/80 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-purple-400" />
                3. WORKFLOW ENGINE
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                getPillarStatus(workflowIssues) === 'error'
                  ? 'bg-rose-950 text-rose-400 border border-rose-800'
                  : getPillarStatus(workflowIssues) === 'warning'
                  ? 'bg-amber-950 text-amber-400 border border-amber-800'
                  : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              }`}>
                {getPillarStatus(workflowIssues) === 'error' ? 'BLOCKED' : getPillarStatus(workflowIssues) === 'warning' ? 'CAUTION' : 'COMPLIANT'}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 space-y-0.5">
              <p>• Doctrine of Merger Detection</p>
              <p>• IRS HEMS Ascertainable Standard Guardrail</p>
              <p>• Mandatory Successor & Remainder Continuity</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
