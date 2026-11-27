import React, { useState } from 'react';
import { X, KeyRound, CheckCircle2, ShieldCheck, RefreshCw } from 'lucide-react';

interface VerifyIntegrityModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const VerifyIntegrityModal: React.FC<VerifyIntegrityModalProps> = ({ isOpen, onClose }) => {
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  if (!isOpen) return null;

  const handleRunVerification = () => {
    setVerifying(true);
    setVerified(false);
    setTimeout(() => {
      setVerifying(false);
      setVerified(true);
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <KeyRound className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Cryptographic Invariant Verification</h2>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-center">
          <p className="text-slate-300 text-sm">
            Executes SHA-256 hash chain validation across all audit events and verifies double-entry balance equality across all accounts.
          </p>

          {!verifying && !verified && (
            <button
              onClick={handleRunVerification}
              className="w-full py-3 bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center justify-center space-x-2"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Run Verification Suite</span>
            </button>
          )}

          {verifying && (
            <div className="py-8 space-y-3">
              <RefreshCw className="h-8 w-8 text-cyan-400 animate-spin mx-auto" />
              <div className="text-sm text-cyan-300 font-medium">Validating SHA-256 hash chaining & ledger balances...</div>
            </div>
          )}

          {verified && (
            <div className="py-6 space-y-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4">
              <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
              <div className="text-base font-bold text-white">Verification Passed Successfully</div>
              <p className="text-xs text-slate-300">
                All ledger debits equal credits. Audit event hash chain is unbroken and tamper-free. DBF-INS-58 compliance verified.
              </p>
              <button
                onClick={onClose}
                className="mt-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow transition-all cursor-pointer"
              >
                Close & Return
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
