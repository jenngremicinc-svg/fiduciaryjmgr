import React from 'react';
import { ControlObjective } from '../types';
import { ShieldCheck, CheckCircle2, FileText, ExternalLink } from 'lucide-react';

interface ComplianceViewProps {
  controls: ControlObjective[];
}

export const ComplianceView: React.FC<ComplianceViewProps> = ({ controls }) => {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
          <ShieldCheck className="h-4 w-4" />
          <span>DBF-INS-58 Control Framework & Compliance</span>
        </div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Compliance & Control Objectives</h1>
        <p className="text-slate-400 text-sm mt-1">
          Continuous assurance and invariant verification against DBF-INS-58 fiduciary standards for agent wallet execution and treasury integrity.
        </p>
      </div>

      {/* Controls List */}
      <div className="space-y-4">
        {controls.map(ctrl => (
          <div key={ctrl.id} className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-3">
                <span className="font-mono font-bold text-cyan-400 text-sm px-2.5 py-1 rounded bg-slate-800 border border-slate-700">
                  {ctrl.code}
                </span>
                <h3 className="text-lg font-bold text-white">{ctrl.title}</h3>
              </div>
              <div className="flex items-center space-x-3">
                <span className="text-xs uppercase px-2.5 py-1 rounded-full font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center space-x-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{ctrl.status}</span>
                </span>
              </div>
            </div>

            <p className="text-slate-300 text-sm">{ctrl.description}</p>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80">
              <div className="flex items-center space-x-2">
                <span>Domain: <strong className="text-slate-200 capitalize">{ctrl.domain}</strong></span>
                <span>•</span>
                <span>Last Tested: <strong className="text-slate-200">{new Date(ctrl.lastTestedAt).toLocaleString()}</strong></span>
              </div>
              <div className="flex items-center space-x-1 font-mono text-cyan-400">
                <FileText className="h-3.5 w-3.5" />
                <span>Evidence Ref: {ctrl.evidenceReference}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
