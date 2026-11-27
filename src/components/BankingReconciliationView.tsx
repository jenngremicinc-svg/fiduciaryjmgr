import React, { useState } from 'react';
import { ShieldCheck, Upload, FileText, CheckCircle2, AlertTriangle, RefreshCw, ArrowRightLeft, Search } from 'lucide-react';
import { JournalEntry } from '../types';

interface ReconciliationItem {
  id: string;
  statementDate: string;
  description: string;
  amount: number;
  type: 'debit' | 'credit';
  status: 'MATCHED' | 'UNMATCHED_EXTERNAL' | 'AMOUNT_MISMATCH' | 'TIMING_DIFFERENCE';
  matchedJournalId?: string;
  discrepancyNotes?: string;
}

interface BankingReconciliationViewProps {
  journals: JournalEntry[];
}

export const BankingReconciliationView: React.FC<BankingReconciliationViewProps> = ({ journals }) => {
  const [statementFile, setStatementFile] = useState<string | null>(null);
  const [reconciliationItems, setReconciliationItems] = useState<ReconciliationItem[]>([
    {
      id: 'rec_01',
      statementDate: '2026-11-26',
      description: 'ACH Outbound - Agent Liquidity Transfer',
      amount: 250000.00,
      type: 'debit',
      status: 'MATCHED',
      matchedJournalId: journals[0]?.entryNumber || 'JE-2026-0092',
    },
    {
      id: 'rec_02',
      statementDate: '2026-11-26',
      description: 'Wire Inbound - Counterparty Settlement',
      amount: 150000.00,
      type: 'credit',
      status: 'AMOUNT_MISMATCH',
      discrepancyNotes: 'Bank statement reflects $150,000.00; internal ledger shows $149,500.00 ($500 wire fee difference).'
    },
    {
      id: 'rec_03',
      statementDate: '2026-11-27',
      description: 'Ad-hoc Cloud Infrastructure Gas Fee',
      amount: 12500.25,
      type: 'debit',
      status: 'UNMATCHED_EXTERNAL',
      discrepancyNotes: 'Present on bank statement but missing internal matching journal entry.'
    }
  ]);

  const [selectedFilter, setSelectedFilter] = useState<string>('ALL');

  const handleSimulateImport = () => {
    setStatementFile('bank_statement_nov_2026_stmt.csv');
    // Add a new mock imported item
    const newItem: ReconciliationItem = {
      id: `rec_${Date.now().toString().slice(-4)}`,
      statementDate: new Date().toISOString().split('T')[0],
      description: 'Autonomous Agent Micro-Sweep',
      amount: 8400.00,
      type: 'debit',
      status: 'MATCHED',
      matchedJournalId: 'JE-2026-0093'
    };
    setReconciliationItems(prev => [newItem, ...prev]);
  };

  const filteredItems = reconciliationItems.filter(item => {
    if (selectedFilter === 'ALL') return true;
    return item.status === selectedFilter;
  });

  const matchedCount = reconciliationItems.filter(i => i.status === 'MATCHED').length;
  const discrepancyCount = reconciliationItems.filter(i => i.status !== 'MATCHED').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <ArrowRightLeft className="h-4 w-4" />
            <span>FND-10 Banking Reconciliation & Settlement Control</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Banking Reconciliation Engine</h1>
          <p className="text-slate-400 text-sm mt-1">
            Compare internal ledger entries against independent bank statements and payment provider feeds to resolve discrepancies without silent corrections.
          </p>
        </div>

        <div>
          <label className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center space-x-2">
            <Upload className="h-4 w-4" />
            <span>Import Bank Statement</span>
            <input type="file" className="hidden" onChange={handleSimulateImport} />
          </label>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs font-medium uppercase text-slate-400">Active Statement File</span>
          <div className="text-sm font-bold text-cyan-300 mt-1 truncate">
            {statementFile || 'No file imported (Using default feed)'}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs font-medium uppercase text-slate-400">Matched Records</span>
          <div className="text-xl font-bold text-emerald-400 mt-1 flex items-center space-x-2">
            <CheckCircle2 className="h-5 w-5" />
            <span>{matchedCount} / {reconciliationItems.length}</span>
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs font-medium uppercase text-slate-400">Discrepancies / Holds</span>
          <div className="text-xl font-bold text-amber-400 mt-1 flex items-center space-x-2">
            <AlertTriangle className="h-5 w-5" />
            <span>{discrepancyCount} Requires Review</span>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        {['ALL', 'MATCHED', 'AMOUNT_MISMATCH', 'UNMATCHED_EXTERNAL', 'TIMING_DIFFERENCE'].map(filter => (
          <button
            key={filter}
            onClick={() => setSelectedFilter(filter)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
              selectedFilter === filter
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white bg-slate-800/40'
            }`}
          >
            {filter.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Reconciliation Items Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-800/80 border-b border-slate-700 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Statement Date</th>
                <th className="py-3 px-4">Bank Description</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Reconciliation Status</th>
                <th className="py-3 px-4">Matched Internal Ref</th>
                <th className="py-3 px-4">Discrepancy Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {filteredItems.map(item => (
                <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-3.5 px-4 font-mono text-slate-300">{item.statementDate}</td>
                  <td className="py-3.5 px-4 text-white font-medium">{item.description}</td>
                  <td className="py-3.5 px-4 text-right font-mono font-bold text-white">
                    ${item.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ({item.type.toUpperCase()})
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                      item.status === 'MATCHED' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                      item.status === 'AMOUNT_MISMATCH' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                      'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    }`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-cyan-400">
                    {item.matchedJournalId || '— Unmatched —'}
                  </td>
                  <td className="py-3.5 px-4 text-slate-400 text-xs max-w-xs">
                    {item.discrepancyNotes || 'No exceptions recorded.'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
