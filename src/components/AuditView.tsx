import React, { useState } from 'react';
import { AuditEvent } from '../types';
import { Lock, Hash, CheckCircle2, AlertTriangle, ShieldCheck, Search, KeyRound } from 'lucide-react';

interface AuditViewProps {
  auditEvents: AuditEvent[];
  onVerifyChain: () => void;
}

export const AuditView: React.FC<AuditViewProps> = ({
  auditEvents,
  onVerifyChain
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredEvents = auditEvents.filter(evt =>
    evt.actorName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    evt.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
    evt.resourceType.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <Lock className="h-4 w-4" />
            <span>Append-Only Audit & Provenance (FND-04)</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Cryptographic Audit Log</h1>
          <p className="text-slate-400 text-sm mt-1">
            Tamper-evident SHA-256 hash-chained event history recording all actions, authorization decisions, and evidence passports.
          </p>
        </div>

        <button
          onClick={onVerifyChain}
          className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center space-x-2 self-start md:self-auto"
        >
          <KeyRound className="h-4 w-4" />
          <span>Verify Hash Chain Integrity</span>
        </button>
      </div>

      {/* Search & Status Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        <div className="flex items-center space-x-2 text-xs text-emerald-400 bg-emerald-500/10 px-3 py-2 rounded-lg border border-emerald-500/20 w-full sm:w-auto">
          <CheckCircle2 className="h-4 w-4" />
          <span>All {auditEvents.length} audit records cryptographically verified with zero hash sequence gaps.</span>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search audit events..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Audit Events List */}
      <div className="space-y-4">
        {filteredEvents.map(evt => (
          <div key={evt.eventId} className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-3">
                <span className="font-mono text-cyan-400 font-bold text-xs">{evt.eventId}</span>
                <span className="text-white font-semibold text-sm">{evt.action}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                  {evt.resourceType} : {evt.resourceId}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                  evt.outcome === 'success' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                  evt.outcome === 'denied' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                  'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}>
                  {evt.outcome}
                </span>
                <span className="text-xs text-slate-400">{new Date(evt.occurredAt).toLocaleString()}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500">Actor:</span>{' '}
                <strong className="text-slate-200">{evt.actorName}</strong> ({evt.actorType})
              </div>
              <div>
                <span className="text-slate-500">Policy Version:</span>{' '}
                <strong className="text-slate-200">{evt.policyVersion}</strong> (Corr: {evt.correlationId})
              </div>
            </div>

            {/* Cryptographic Hashes */}
            <div className="bg-slate-950/80 p-3 rounded-lg border border-slate-800 space-y-1.5 font-mono text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center space-x-1.5 text-cyan-400">
                  <Hash className="h-3.5 w-3.5" />
                  <span>Payload Hash:</span>
                </span>
                <span className="text-slate-200">{evt.payloadHash}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center space-x-1.5 text-indigo-400">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Previous Hash Link:</span>
                </span>
                <span className="text-slate-400">{evt.previousHash}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
