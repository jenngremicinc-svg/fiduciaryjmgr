import React, { useState } from 'react';
import { LedgerAccount, JournalEntry } from '../types';
import { Wallet, PlusCircle, CheckCircle2, Hash, FileSpreadsheet, Search, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

interface LedgerViewProps {
  accounts: LedgerAccount[];
  journals: JournalEntry[];
  onOpenNewJournal: () => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  accounts,
  journals,
  onOpenNewJournal
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'accounts' | 'journals'>('accounts');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredAccounts = accounts.filter(acc => 
    acc.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    acc.accountNumber.includes(searchTerm)
  );

  const filteredJournals = journals.filter(j =>
    j.entryNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
    j.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalAssets = accounts.filter(a => a.type === 'asset').reduce((s, a) => s + a.balance, 0);
  const totalLiabilities = accounts.filter(a => a.type === 'liability').reduce((s, a) => s + a.balance, 0);
  const totalEquity = accounts.filter(a => a.type === 'equity').reduce((s, a) => s + a.balance, 0);

  return (
    <div className="space-y-6">
      {/* Header & Stats */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <FileSpreadsheet className="h-4 w-4" />
            <span>Double-Entry Accounting Engine (FND-05)</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Ledger & Chart of Accounts</h1>
          <p className="text-slate-400 text-sm mt-1">
            Authoritative financial records with immutable journal posting and automatic debit/credit balance invariants.
          </p>
        </div>

        <button
          onClick={onOpenNewJournal}
          className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-cyan-600/30 transition-all cursor-pointer flex items-center space-x-2 self-start md:self-auto"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Post New Journal Entry</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs font-medium uppercase text-slate-400">Total Assets</span>
          <div className="text-xl font-bold text-white mt-1">
            ${totalAssets.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs font-medium uppercase text-slate-400">Total Liabilities</span>
          <div className="text-xl font-bold text-white mt-1">
            ${totalLiabilities.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs font-medium uppercase text-slate-400">Total Equity</span>
          <div className="text-xl font-bold text-white mt-1">
            ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Sub-tabs & Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        <div className="flex space-x-2 w-full sm:w-auto">
          <button
            onClick={() => setActiveSubTab('accounts')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              activeSubTab === 'accounts'
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Chart of Accounts ({accounts.length})
          </button>
          <button
            onClick={() => setActiveSubTab('journals')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              activeSubTab === 'journals'
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Posted Journals ({journals.length})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search accounts or journals..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Accounts Table */}
      {activeSubTab === 'accounts' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-800/80 border-b border-slate-700 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Account #</th>
                  <th className="py-3 px-4">Account Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Currency</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-sm">
                {filteredAccounts.map(acc => (
                  <tr key={acc.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-semibold text-cyan-400">{acc.accountNumber}</td>
                    <td className="py-3.5 px-4 text-white font-medium">
                      {acc.name}
                      {acc.isControlAccount && (
                        <span className="ml-2 text-[10px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                          Control
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 capitalize text-slate-300">{acc.type}</td>
                    <td className="py-3.5 px-4 text-slate-400 font-mono">{acc.currency}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-white">
                      ${acc.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-xs bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="h-3 w-3" />
                        <span className="capitalize">{acc.status}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Journals Table */}
      {activeSubTab === 'journals' && (
        <div className="space-y-4">
          {filteredJournals.map(j => (
            <div key={j.id} className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center space-x-3">
                  <span className="font-mono font-bold text-cyan-400 text-sm">{j.entryNumber}</span>
                  <span className="text-white font-medium">{j.description}</span>
                </div>
                <div className="flex items-center space-x-3 text-xs">
                  <span className="text-slate-400">Actor: <strong className="text-slate-300">{j.actorName}</strong></span>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-semibold uppercase">
                    {j.status}
                  </span>
                </div>
              </div>

              {/* Journal Lines */}
              <div className="bg-slate-950/60 rounded-lg p-3 border border-slate-800/80 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-slate-500 uppercase border-b border-slate-800 pb-2">
                      <th className="pb-2">Account</th>
                      <th className="pb-2 text-right">Debit</th>
                      <th className="pb-2 text-right">Credit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900">
                    {j.lines.map((line, idx) => (
                      <tr key={idx} className="font-mono">
                        <td className="py-2 text-slate-300 font-sans">
                          <span className="text-cyan-400 font-semibold mr-2">{line.accountNumber}</span>
                          {line.accountName}
                        </td>
                        <td className="py-2 text-right text-white">
                          {line.debit > 0 ? `$${line.debit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '—'}
                        </td>
                        <td className="py-2 text-right text-white">
                          {line.credit > 0 ? `$${line.credit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Footer hash and timestamp */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/60">
                <div className="flex items-center space-x-2 font-mono">
                  <Hash className="h-3.5 w-3.5 text-cyan-400" />
                  <span className="text-slate-500">Hash:</span>
                  <span className="text-slate-300">{j.hash.slice(0, 32)}...</span>
                </div>
                <div>Posted at: {new Date(j.postedAt).toLocaleString()}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
