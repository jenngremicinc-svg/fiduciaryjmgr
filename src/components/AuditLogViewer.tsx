import React, { useState } from 'react';
import { ShieldCheck, Lock, Link2, CheckCircle2, AlertTriangle, RefreshCw, Key, FileCode } from 'lucide-react';
import { FiduciaryAuditLogEntry } from '../types/trust';
import { FiduciaryAuditLogger } from '../services/fiduciaryAuditLogger';

interface Props {
  trustId: string;
}

export const AuditLogViewer: React.FC<Props> = () => {
  const [logs, setLogs] = useState<FiduciaryAuditLogEntry[]>([]);
  const [verificationResult, setVerificationResult] = useState<{ isValid: boolean; checkedCount: number } | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  React.useEffect(() => {
    FiduciaryAuditLogger.getLogsAsync().then(setLogs);
  }, []);

  const handleVerifyChain = () => {
    setIsVerifying(true);
    setTimeout(async () => {
      const refreshed = await FiduciaryAuditLogger.getLogsAsync();
      setLogs(refreshed);
      const result = await FiduciaryAuditLogger.verifyChainIntegrityAsync();
      setVerificationResult({ isValid: result.isValid, checkedCount: result.checkedCount });
      setIsVerifying(false);
    }, 300);
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'TRUST_CREATED':
        return 'bg-blue-900/60 text-blue-300 border-blue-700/60';
      case 'CLAUSE_OVERRIDDEN':
        return 'bg-amber-900/60 text-amber-300 border-amber-700/60';
      case 'SIGNING_INITIATED':
        return 'bg-purple-900/60 text-purple-300 border-purple-700/60';
      case 'SIGNING_COMPLETED':
        return 'bg-emerald-900/60 text-emerald-300 border-emerald-700/60';
      case 'ASSET_VERIFIED':
        return 'bg-teal-900/60 text-teal-300 border-teal-700/60';
      case 'PII_DECRYPTED':
        return 'bg-rose-900/60 text-rose-300 border-rose-700/60';
      default:
        return 'bg-slate-800 text-slate-300 border-slate-700';
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-6 px-4">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-purple-400">
                Evidentiary Court Records
              </span>
              <span className="text-[10px] bg-purple-950 text-purple-300 border border-purple-800 px-2 py-0.5 rounded font-mono">
                SHA-256 Cryptographic Hash Chain
              </span>
            </div>
            <h2 className="text-base font-bold text-white flex items-center gap-2 mt-1">
              <Link2 className="w-5 h-5 text-purple-400" />
              Immutable Fiduciary Audit Log &amp; Hash Chain Explorer
            </h2>
            <p className="text-xs text-slate-400">
              Mandatory for proving fiduciary oversight in court. Every administrative action, PII decryption, and signature execution is permanently chained via application-layer cryptographic hashing.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={handleVerifyChain}
              disabled={isVerifying}
              className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold flex items-center gap-1.5 shadow transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
              Verify Chain Cryptographic Integrity
            </button>
          </div>
        </div>

        {/* Verification Status Banner */}
        {verificationResult && (
          <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            verificationResult.isValid
              ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-300'
              : 'bg-rose-950/40 border-rose-700/60 text-rose-300'
          }`}>
            <div className="flex items-center gap-2 font-medium">
              {verificationResult.isValid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>
                {verificationResult.isValid
                  ? `Cryptographic Audit Chain Intact: All ${verificationResult.checkedCount} historical blocks verified against SHA-256 parents. Zero tampering detected.`
                  : 'Hash Chain Broken: Mismatch detected between block links!'}
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              Verified at {new Date().toLocaleTimeString()}
            </span>
          </div>
        )}
      </div>

      {/* Hash Chain Timeline Cards */}
      <div className="space-y-3">
        {logs.map((entry, idx) => (
          <div 
            key={entry.id}
            className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm text-xs space-y-2.5 transition-all hover:border-slate-700"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-slate-400 text-[11px]">
                  Block #{idx + 1}
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border uppercase ${getActionBadge(entry.action)}`}>
                  {entry.action}
                </span>
                <span className="font-semibold text-white">
                  {entry.actorName}
                </span>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono">
                <span>IP: {entry.ipAddress}</span>
                <span>•</span>
                <span>{new Date(entry.createdAt).toLocaleString()}</span>
              </div>
            </div>

            {/* Metadata Payload */}
            <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 font-mono text-[11px] text-slate-300">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider mb-1 font-bold">
                Contextual Action Metadata (JSONB):
              </div>
              <pre className="text-amber-300/90 whitespace-pre-wrap">
                {JSON.stringify(entry.metadata, null, 2)}
              </pre>
            </div>

            {/* Cryptographic Linkage Block */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] font-mono">
              <div className="bg-slate-950/70 p-2 rounded border border-slate-800/80 truncate text-slate-400">
                <span className="text-purple-400 font-bold block mb-0.5">PREVIOUS HASH:</span>
                <span className="text-slate-300 select-all">{entry.previousHash}</span>
              </div>

              <div className="bg-slate-950/70 p-2 rounded border border-slate-800/80 truncate text-slate-400">
                <span className="text-emerald-400 font-bold block mb-0.5">CURRENT BLOCK SHA-256 HASH:</span>
                <span className="text-slate-200 font-semibold select-all">{entry.currentHash}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
