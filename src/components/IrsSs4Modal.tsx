import React, { useState, useEffect } from 'react';
import { FileText, Copy, Check, Download, Landmark, ShieldCheck, Info } from 'lucide-react';
import { TrustModel } from '../types/trust';
import { IrsEinTaxService, FormSS4Payload } from '../services/irsEinTaxService';

interface Props {
  trust: TrustModel;
  onClose: () => void;
}

export const IrsSs4Modal: React.FC<Props> = ({ trust, onClose }) => {
  const [ss4Payload, setSs4Payload] = useState<FormSS4Payload | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    IrsEinTaxService.prepareSs4Payload(trust).then(payload => {
      setSs4Payload(payload);
    });
  }, [trust]);

  const handleCopy = () => {
    if (ss4Payload) {
      navigator.clipboard.writeText(JSON.stringify(ss4Payload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!ss4Payload) return;
    const blob = new Blob([JSON.stringify(ss4Payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trust.name.replace(/\s+/g, '_')}_IRS_Form_SS4.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 text-xs text-slate-200 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500/20 text-amber-400 rounded-lg">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                IRS Form SS-4 Tax Identification (EIN) Generator
              </h3>
              <p className="text-[11px] text-slate-400">
                Automated Employer Identification Number application workflow for Irrevocable Entities
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>

        {/* Guidance Banner */}
        <div className="bg-amber-950/30 border border-amber-800/50 rounded-lg p-3 text-[11px] text-amber-200 flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {ss4Payload?.guidance_notes}
          </span>
        </div>

        {/* Form Fields Map Grid */}
        {ss4Payload && (
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 font-mono text-[11px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-slate-800">
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 1: LEGAL TRUST NAME</span>
                <span className="text-white font-bold">{ss4Payload.line1_legal_name}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 3: EXECUTOR / TRUSTEE</span>
                <span className="text-slate-200">{ss4Payload.line3_executor_or_trustee}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-slate-800">
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 4A-B: MAILING ADDRESS</span>
                <span className="text-slate-200">{ss4Payload.line4a_street_address}, {ss4Payload.line4b_city_state_zip}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 7A-B: RESPONSIBLE PARTY &amp; DECRYPTED SSN</span>
                <span className="text-emerald-300 font-semibold">{ss4Payload.line7a_responsible_party_name} ({ss4Payload.line7b_responsible_party_ssn})</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-3 border-b border-slate-800">
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 9A: ENTITY TYPE</span>
                <span className="text-amber-300">{ss4Payload.line9a_type_of_entity}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 10: REASON FOR APPLYING</span>
                <span className="text-slate-200">{ss4Payload.line10_reason_for_applying}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">LINE 12: CLOSING TAX MONTH</span>
                <span className="text-slate-200">{ss4Payload.line12_closing_month_of_accounting_year}</span>
              </div>
            </div>

            <div className="pt-1">
              <span className="text-slate-500 block text-[10px]">SIGNATORY CAPACITY &amp; PHONE</span>
              <span className="text-slate-300">
                {ss4Payload.trustee_signature_authority.authorized_signatory_name} • {ss4Payload.trustee_signature_authority.capacity} • {ss4Payload.trustee_signature_authority.phone}
              </span>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
          <span className="text-slate-400 text-[11px] font-mono">
            Format: IRS SS-4 EDI Compatible JSON
          </span>
          <div className="flex gap-2">
            <button
              onClick={handleCopy}
              className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 text-xs font-medium"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
            <button
              onClick={handleDownload}
              className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center gap-1.5 text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              Download SS-4 Packet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
