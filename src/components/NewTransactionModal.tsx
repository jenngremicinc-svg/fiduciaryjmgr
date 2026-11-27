import React, { useState } from 'react';
import { X, PlusCircle, ShieldCheck } from 'lucide-react';

interface NewTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitIntent: (intent: {
    title: string;
    amount: number;
    sourceAccount: string;
    destinationAccount: string;
    requestedBy: string;
    agentId?: string;
  }) => void;
}

export const NewTransactionModal: React.FC<NewTransactionModalProps> = ({
  isOpen,
  onClose,
  onSubmitIntent
}) => {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [sourceAccount, setSourceAccount] = useState('1000 - Operating Cash Reserve');
  const [destinationAccount, setDestinationAccount] = useState('2000 - Autonomous Agent Liabilities');
  const [requestedBy, setRequestedBy] = useState('Sarah Chen (Treasury Head)');
  const [agentId, setAgentId] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !amount) return;

    onSubmitIntent({
      title,
      amount: parseFloat(amount) || 0,
      sourceAccount,
      destinationAccount,
      requestedBy,
      agentId: agentId || undefined
    });

    setTitle('');
    setAmount('');
    setAgentId('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <PlusCircle className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">New Transaction Intent / Entry</h2>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Transaction Purpose / Title</label>
            <input
              type="text"
              required
              placeholder="e.g. Agent Swarm #4 Liquidity Allocation"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Amount (USD)</label>
              <input
                type="number"
                step="0.01"
                required
                placeholder="25000.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Agent ID (Optional)</label>
              <input
                type="text"
                placeholder="agt_alpha_v2"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Source Account</label>
              <select
                value={sourceAccount}
                onChange={(e) => setSourceAccount(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="1000 - Operating Cash Reserve">1000 - Operating Cash Reserve</option>
                <option value="1100 - Agent Wallet Liquidity Pool">1100 - Agent Wallet Liquidity Pool</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Destination Account</label>
              <select
                value={destinationAccount}
                onChange={(e) => setDestinationAccount(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="2000 - Autonomous Agent Liabilities">2000 - Autonomous Agent Liabilities</option>
                <option value="5000 - Smart Contract Gas & Settlement">5000 - Smart Contract Gas & Settlement</option>
                <option value="External Counterparty Wallet">External Counterparty Wallet</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 uppercase mb-1">Requested By</label>
            <input
              type="text"
              required
              value={requestedBy}
              onChange={(e) => setRequestedBy(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="bg-slate-800/50 p-3 rounded-lg border border-slate-700 flex items-center space-x-2 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>Intent will undergo automated Segregation of Duties (SoD) policy checks and idempotency validation upon submission.</span>
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium rounded-lg transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold rounded-lg shadow-lg shadow-cyan-600/30 transition-all cursor-pointer"
            >
              Submit Intent
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
