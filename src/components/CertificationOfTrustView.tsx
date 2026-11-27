import React, { useState } from 'react';
import { 
  Building2, 
  Copy, 
  Check, 
  Printer, 
  Download, 
  Lock, 
  ShieldCheck, 
  Info,
  FileCheck
} from 'lucide-react';
import { TrustData, StateJurisdiction } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';
import { compileCertificationOfTrust } from '../services/documentCompiler';

interface Props {
  trust: TrustData;
}

export const CertificationOfTrustView: React.FC<Props> = ({ trust }) => {
  const [copied, setCopied] = useState(false);
  const stateCode = (trust.governingState || 'CA') as StateJurisdiction;
  const stateProfile = STATE_STATUTORY_PROFILES[stateCode] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
  const certText = compileCertificationOfTrust(trust);

  const handleCopy = () => {
    navigator.clipboard.writeText(certText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const element = document.createElement('a');
    const file = new Blob([certText], { type: 'text/plain;charset=utf-8' });
    element.href = URL.createObjectURL(file);
    element.download = `${trust.trustName.replace(/\s+/g, '_')}_Certification_of_Trust.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner explaining the statutory purpose */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
                Statutory Bank Instrument
              </span>
              <span className="text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded font-mono">
                {stateProfile.certificationOfTrustRef}
              </span>
            </div>
            <h2 className="text-base font-bold text-white flex items-center gap-2 mt-1">
              <Building2 className="w-5 h-5 text-amber-400" />
              Certification of Trust (Memorandum of Trust)
            </h2>
            <p className="text-xs text-slate-400">
              Conclusive proof of trustee powers for banks, title insurers, and escrow without disclosing confidential beneficiary distribution terms.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={handleCopy}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 flex items-center gap-1.5 font-medium transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={handleDownload}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 flex items-center gap-1.5 font-medium transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              onClick={() => window.print()}
              className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1.5 shadow transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Certificate
            </button>
          </div>
        </div>

        {/* Legal Privacy Shield Notice */}
        <div className="bg-blue-950/40 border border-blue-800/60 rounded-lg p-3 text-xs text-blue-200 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-blue-300">
              Statutory Privacy Protection (UTC § 1013 / {stateProfile.certificationOfTrustRef}):
            </div>
            <p className="text-[11px] text-blue-300/80 leading-relaxed">
              Under state law, banks and institutions may NOT demand copies of the entire trust agreement or dispositive provisions. Presenting this Certification of Trust satisfies all institutional verification requirements and grants the institution statutory immunity from third-party liability.
            </p>
          </div>
        </div>
      </div>

      {/* Official Certificate Paper View */}
      <div className="bg-white text-slate-900 rounded-xl p-8 sm:p-12 shadow-2xl border border-slate-300 font-serif leading-relaxed text-sm selection:bg-amber-200">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="text-center space-y-2 border-b-2 border-slate-900 pb-5">
            <h1 className="text-xl font-black uppercase tracking-wider font-serif">
              Certification of Trust
            </h1>
            <div className="text-xs font-sans text-slate-600 tracking-wider uppercase font-semibold">
              Executed Pursuant to {stateProfile.certificationOfTrustRef}
            </div>
            <div className="text-sm font-bold text-slate-800">
              {trust.trustName.toUpperCase()}
            </div>
          </div>

          <div className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 p-6 rounded border border-slate-200 overflow-x-auto">
            {certText}
          </div>
        </div>
      </div>
    </div>
  );
};
