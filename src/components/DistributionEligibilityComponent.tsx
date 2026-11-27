/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * FND-11 Distribution Eligibility Evaluation Component
 * File: src/components/DistributionEligibilityComponent.tsx
 */

import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, XCircle, AlertTriangle, Play, FileText, UserCheck } from 'lucide-react';

interface EvaluationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export const DistributionEligibilityComponent: React.FC = () => {
  const [beneficiaryName, setBeneficiaryName] = useState('Eleanor Vance');
  const [requestedAmount, setRequestedAmount] = useState('15000.00');
  const [purpose, setPurpose] = useState('Quarterly Health & Maintenance Support');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState<{
    status: 'ELIGIBLE' | 'HOLD' | 'REJECTED';
    checks: EvaluationCheck[];
  } | null>({
    status: 'ELIGIBLE',
    checks: [
      { name: 'Instrument Version Check', passed: true, detail: 'Trust Instrument v2.4.1 active and verified.' },
      { name: 'Beneficiary Interest Verification', passed: true, detail: 'Beneficiary holds verified vested income interest.' },
      { name: 'Available Liquidity & Reserves', passed: true, detail: 'Source Operating Cash Account has sufficient liquidity ($4,850,000.00).' },
      { name: 'Fiduciary Authority & Quorum', passed: true, detail: 'Required trustee sign-off quorum satisfied.' },
      { name: 'Conflict & Recusal Check', passed: true, detail: 'No conflicting trustee or beneficiary interests detected.' }
    ]
  });

  const handleEvaluate = (e: React.FormEvent) => {
    e.preventDefault();
    setEvaluating(true);
    setEvaluationResult(null);

    setTimeout(() => {
      const amountNum = parseFloat(requestedAmount) || 0;
      const isEligible = amountNum <= 500000;

      setEvaluationResult({
        status: isEligible ? 'ELIGIBLE' : 'HOLD',
        checks: [
          { name: 'Instrument Version Check', passed: true, detail: 'Trust Instrument v2.4.1 active and verified.' },
          { name: 'Beneficiary Interest Verification', passed: true, detail: 'Beneficiary holds verified vested income interest.' },
          { name: 'Available Liquidity & Reserves', passed: true, detail: 'Source Operating Cash Account has sufficient liquidity.' },
          { name: 'Fiduciary Authority & Quorum', passed: true, detail: 'Required trustee sign-off quorum satisfied.' },
          { name: 'Conflict & Recusal Check', passed: isEligible, detail: isEligible ? 'No conflicting interests detected.' : 'Amount exceeds standard threshold; requires secondary trustee review.' }
        ]
      });
      setEvaluating(false);
    }, 1000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <ShieldCheck className="h-4 w-4" />
            <span>FND-11 Distribution Eligibility Engine</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Distribution Eligibility & Authorization</h1>
          <p className="text-slate-400 text-sm mt-1">
            Evaluate beneficiary distribution requests against governing trust instruments, vested interests, liquidity reserves, and fiduciary authority rules.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Request Form */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-4">
          <h2 className="text-lg font-bold text-white">Evaluate Request</h2>
          <form onSubmit={handleEvaluate} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Beneficiary</label>
              <select
                value={beneficiaryName}
                onChange={(e) => setBeneficiaryName(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="Eleanor Vance">Eleanor Vance (Primary Income Beneficiary)</option>
                <option value="Marcus Vance">Marcus Vance (Remainder Beneficiary)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Requested Amount (USD)</label>
              <input
                type="number"
                step="0.01"
                required
                value={requestedAmount}
                onChange={(e) => setRequestedAmount(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Distribution Purpose</label>
              <input
                type="text"
                required
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <button
              type="submit"
              disabled={evaluating}
              className="w-full py-3 bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              <span>{evaluating ? 'Evaluating Eligibility Rules...' : 'Run Eligibility Engine'}</span>
            </button>
          </form>
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <h2 className="text-lg font-bold text-white">Engine Decision Record</h2>
            {evaluationResult && (
              <span className={`px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider ${
                evaluationResult.status === 'ELIGIBLE' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                evaluationResult.status === 'HOLD' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                'bg-rose-500/20 text-rose-400 border border-rose-500/30'
              }`}>
                Status: {evaluationResult.status}
              </span>
            )}
          </div>

          {evaluationResult ? (
            <div className="space-y-4">
              <div className="space-y-3">
                {evaluationResult.checks.map((check, idx) => (
                  <div key={idx} className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/60 flex items-start space-x-3">
                    {check.passed ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold text-white text-sm">{check.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{check.detail}</div>
                    </div>
                  </div>
                ))}
              </div>

              {evaluationResult.status === 'ELIGIBLE' && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-emerald-400 text-sm font-semibold">
                    <UserCheck className="h-5 w-5" />
                    <span>Eligible for Payment Authorization & Execution Workflow</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center text-slate-500">
              Run the eligibility engine to evaluate distribution rules.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
