import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, CheckCircle2, Clock, AlertTriangle, Send, Cpu, Lock } from 'lucide-react';

export type PaymentState = 
  | 'DRAFT'
  | 'SUBMITTED'
  | 'VALIDATING'
  | 'APPROVAL_PENDING'
  | 'AUTHORIZED'
  | 'QUEUED'
  | 'SENT'
  | 'PROCESSING'
  | 'SETTLED'
  | 'FAILED'
  | 'HELD';

interface PaymentInstruction {
  id: string;
  reference: string;
  rail: 'ACH' | 'Wire' | 'RTP' | 'FedNow' | 'SWIFT' | 'Internal';
  beneficiary: string;
  amount: number;
  currency: string;
  state: PaymentState;
  createdAt: string;
  idempotencyKey: string;
}

export const PaymentInstructionManager: React.FC = () => {
  const [instructions, setInstructions] = useState<PaymentInstruction[]>([
    {
      id: 'pay_01',
      reference: 'PAY-2026-0921',
      rail: 'Wire',
      beneficiary: 'Global Custody Clearinghouse Ltd',
      amount: 450000.00,
      currency: 'USD',
      state: 'AUTHORIZED',
      createdAt: '2026-11-27T08:30:00Z',
      idempotencyKey: 'idem_pay_01_abc'
    },
    {
      id: 'pay_02',
      reference: 'PAY-2026-0922',
      rail: 'ACH',
      beneficiary: 'Autonomous Agent Compute Grid LLC',
      amount: 32500.50,
      currency: 'USD',
      state: 'SETTLED',
      createdAt: '2026-11-26T14:15:00Z',
      idempotencyKey: 'idem_pay_02_xyz'
    },
    {
      id: 'pay_03',
      reference: 'PAY-2026-0923',
      rail: 'RTP',
      beneficiary: 'Smart Contract Settlement Pool #4',
      amount: 15000.00,
      currency: 'USD',
      state: 'APPROVAL_PENDING',
      createdAt: '2026-11-27T10:00:00Z',
      idempotencyKey: 'idem_pay_03_def'
    }
  ]);

  const [selectedStateFilter, setSelectedStateFilter] = useState<string>('ALL');

  const advanceState = (id: string) => {
    const sequence: PaymentState[] = [
      'DRAFT', 'SUBMITTED', 'VALIDATING', 'APPROVAL_PENDING', 
      'AUTHORIZED', 'QUEUED', 'SENT', 'PROCESSING', 'SETTLED'
    ];

    setInstructions(prev => prev.map(item => {
      if (item.id === id) {
        const currentIndex = sequence.indexOf(item.state);
        if (currentIndex >= 0 && currentIndex < sequence.length - 1) {
          return { ...item, state: sequence[currentIndex + 1] };
        }
      }
      return item;
    }));
  };

  const filteredInstructions = instructions.filter(i => {
    if (selectedStateFilter === 'ALL') return true;
    return i.state === selectedStateFilter;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <Send className="h-4 w-4" />
            <span>FND-10 Payment Instruction Lifecycle & Rails</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Payment Instruction Manager</h1>
          <p className="text-slate-400 text-sm mt-1">
            Track outbound payment requests from DRAFT through dual control, authorization, and confirmed settlement.
          </p>
        </div>
      </div>

      {/* State Filter Buttons */}
      <div className="flex flex-wrap gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        {['ALL', 'DRAFT', 'APPROVAL_PENDING', 'AUTHORIZED', 'QUEUED', 'SETTLED'].map(state => (
          <button
            key={state}
            onClick={() => setSelectedStateFilter(state)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
              selectedStateFilter === state
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white bg-slate-800/40'
            }`}
          >
            {state.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Instructions List */}
      <div className="space-y-4">
        {filteredInstructions.map(pay => (
          <div key={pay.id} className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-3">
                <span className="font-mono font-bold text-cyan-400 text-sm px-2.5 py-1 rounded bg-slate-800 border border-slate-700">
                  {pay.reference}
                </span>
                <span className="text-white font-bold">{pay.beneficiary}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono">
                  Rail: {pay.rail}
                </span>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold font-mono text-white">
                  ${pay.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} {pay.currency}
                </div>
              </div>
            </div>

            {/* State Machine Visualization */}
            <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80 flex items-center justify-between overflow-x-auto gap-2">
              {['SUBMITTED', 'VALIDATING', 'APPROVAL_PENDING', 'AUTHORIZED', 'QUEUED', 'SETTLED'].map((st, idx) => {
                const statesOrder = ['SUBMITTED', 'VALIDATING', 'APPROVAL_PENDING', 'AUTHORIZED', 'QUEUED', 'SETTLED'];
                const currentIndex = statesOrder.indexOf(pay.state);
                const stepIndex = statesOrder.indexOf(st);
                const isPassed = stepIndex <= currentIndex;
                const isCurrent = pay.state === st;

                return (
                  <div key={st} className="flex items-center space-x-2 shrink-0">
                    <div className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      isCurrent ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/20 font-bold' :
                      isPassed ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                      'bg-slate-800/50 text-slate-500 border border-slate-800'
                    }`}>
                      <span>{st.replace('_', ' ')}</span>
                    </div>
                    {idx < statesOrder.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-slate-600" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer controls */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
              <span className="text-slate-400 font-mono">Idempotency Key: {pay.idempotencyKey}</span>
              {pay.state !== 'SETTLED' && (
                <button
                  onClick={() => advanceState(pay.id)}
                  className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded-lg shadow transition-all cursor-pointer flex items-center space-x-1"
                >
                  <span>Advance Payment State</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              {pay.state === 'SETTLED' && (
                <span className="text-emerald-400 font-semibold flex items-center space-x-1">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Settlement Confirmed</span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
