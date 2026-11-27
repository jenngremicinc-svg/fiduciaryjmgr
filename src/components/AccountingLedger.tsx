import React, { useState } from 'react';
import { 
  DollarSign, 
  ArrowRightLeft, 
  Plus, 
  Printer, 
  BookOpen, 
  Download, 
  FileSpreadsheet, 
  ShieldCheck,
  CheckCircle2,
  Scale
} from 'lucide-react';
import { LedgerTransaction, UFIPACategory, TrustModel } from '../types/trust';
import { generateAccountingSummary, calculateUFIPASplit } from '../services/accountingEngine';

interface Props {
  trust: TrustModel;
  transactions: LedgerTransaction[];
  setTransactions: React.Dispatch<React.SetStateAction<LedgerTransaction[]>>;
}

export const AccountingLedger: React.FC<Props> = ({
  trust,
  transactions,
  setTransactions
}) => {
  const [viewMode, setViewMode] = useState<'SPLIT_LEDGER' | 'COURT_NFAS'>('SPLIT_LEDGER');
  const [subLedgerFilter, setSubLedgerFilter] = useState<'ALL' | 'PRINCIPAL' | 'INCOME'>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);

  // New Transaction Form State
  const [newDesc, setNewDesc] = useState('');
  const [newAmount, setNewAmount] = useState<string>('5000');
  const [newCategory, setNewCategory] = useState<UFIPACategory>('INCOME_DIVIDEND');
  const [newPayee, setNewPayee] = useState('Vanguard Dividend Custody');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);

  const summary = generateAccountingSummary(transactions);

  const filteredTransactions = transactions.filter(tx => {
    if (subLedgerFilter === 'PRINCIPAL') return tx.principalPortion > 0;
    if (subLedgerFilter === 'INCOME') return tx.incomePortion > 0;
    return true;
  });

  const handleAddTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const gross = parseFloat(newAmount) || 0;
    const split = calculateUFIPASplit(newCategory, gross);

    const newTx: LedgerTransaction = {
      id: `tx-${Date.now()}`,
      date: newDate,
      description: newDesc,
      category: newCategory,
      grossAmount: gross,
      principalPortion: split.principalPortion,
      incomePortion: split.incomePortion,
      courtSchedule: split.defaultSchedule,
      payeeOrSource: newPayee,
      notes: `UFIPA statutory allocation applied to ${split.defaultSchedule}`
    };

    setTransactions(prev => [newTx, ...prev]);
    setShowAddModal(false);
    setNewDesc('');
  };

  const getCategoryLabel = (cat: UFIPACategory) => {
    switch (cat) {
      case 'INCOME_DIVIDEND': return 'Corporate Dividend (Income)';
      case 'INCOME_INTEREST': return 'Bond/Cash Interest (Income)';
      case 'INCOME_RENT': return 'Real Estate Rental (Income)';
      case 'INCOME_ROYALTY_ORDINARY': return 'Ordinary Royalties (Income)';
      case 'PRINCIPAL_CAPITAL_GAIN': return 'Capital Gain Realization (Principal)';
      case 'PRINCIPAL_PROPERTY_SALE': return 'Property / Stock Sale (Principal)';
      case 'PRINCIPAL_RETURN_OF_CAPITAL': return 'Return of Capital / Initial Corpus (Principal)';
      case 'PRINCIPAL_STOCK_SPLIT': return 'Stock Split Proceeds (Principal)';
      case 'EXPENSE_FIDUCIARY_FEE': return 'Fiduciary Management Fee (50/50 UFIPA Split)';
      case 'EXPENSE_CAPITAL_IMPROVEMENT': return 'Capital Improvement (100% Principal)';
      case 'EXPENSE_PROPERTY_TAX': return 'Ordinary Property Tax (100% Income)';
      case 'EXPENSE_COURT_COST': return 'Probate / Court Filing (100% Principal)';
      case 'DISTRIBUTION_BENEFICIARY_INCOME': return 'Income Distribution to Beneficiary';
      case 'DISTRIBUTION_BENEFICIARY_PRINCIPAL': return 'HEMS Principal Distribution';
      default: return cat;
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-6 px-4">
      {/* Pillar 2 Header & Live Metrics */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
                Pillar 2: Accounting Base
              </span>
              <span className="text-[10px] bg-blue-950 text-blue-300 border border-blue-800 px-2 py-0.5 rounded font-mono">
                Uniform Fiduciary Income & Principal Act (UFIPA)
              </span>
            </div>
            <h2 className="text-base font-bold text-white mt-1 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-400" />
              Dual Sub-Ledger & Court-Ready Accounting Engine
            </h2>
            <p className="text-xs text-slate-400">
              Unlike ordinary accounting, fiduciary accounting strictly segregates Principal (reserved for remainder beneficiaries) from Income (payable to current income beneficiaries).
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => setViewMode(viewMode === 'SPLIT_LEDGER' ? 'COURT_NFAS' : 'SPLIT_LEDGER')}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 shadow transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {viewMode === 'SPLIT_LEDGER' ? 'Switch to Court NFAS Format' : 'Switch to Dual Sub-Ledger'}
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1.5 shadow transition-colors"
            >
              <Plus className="w-4 h-4" /> Log Transaction
            </button>
          </div>
        </div>

        {/* 3 Metric Cards for UFIPA */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Principal Ledger Balance */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="font-semibold text-slate-300">Principal Sub-Ledger</span>
              <span className="text-[10px] font-mono text-purple-400 bg-purple-950/60 px-1.5 py-0.5 rounded border border-purple-800">
                Remainder Rights
              </span>
            </div>
            <div className="text-xl font-black font-mono text-purple-300">
              {formatCurrency(summary.endingPrincipalBalance)}
            </div>
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-800/80 flex justify-between">
              <span>Receipts: +{formatCurrency(summary.totalPrincipalReceipts)}</span>
              <span>Disbursed: -{formatCurrency(summary.totalPrincipalDisbursements + summary.totalPrincipalDistributions)}</span>
            </div>
          </div>

          {/* Income Ledger Balance */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="font-semibold text-slate-300">Income Sub-Ledger</span>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-800">
                Income Beneficiary
              </span>
            </div>
            <div className="text-xl font-black font-mono text-emerald-300">
              {formatCurrency(summary.endingIncomeBalance)}
            </div>
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-800/80 flex justify-between">
              <span>Receipts: +{formatCurrency(summary.totalIncomeReceipts)}</span>
              <span>Disbursed: -{formatCurrency(summary.totalIncomeDisbursements + summary.totalIncomeDistributions)}</span>
            </div>
          </div>

          {/* Total Fiduciary Corpus */}
          <div className="bg-slate-950 p-4 rounded-xl border border-amber-500/30 space-y-1 bg-gradient-to-br from-amber-500/5 to-transparent">
            <div className="flex items-center justify-between text-slate-400">
              <span className="font-semibold text-amber-300">Total Fiduciary Corpus</span>
              <span className="text-[10px] font-mono text-amber-400 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-800">
                Net Trust Worth
              </span>
            </div>
            <div className="text-xl font-black font-mono text-white">
              {formatCurrency(summary.totalFiduciaryCorpus)}
            </div>
            <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
              Initial Schedule A Inventory: {formatCurrency(summary.startingPrincipal)}
            </div>
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: DUAL SUB-LEDGER INTERACTIVE VIEW */}
      {viewMode === 'SPLIT_LEDGER' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium">Sub-Ledger View:</span>
              <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800">
                <button
                  onClick={() => setSubLedgerFilter('ALL')}
                  className={`px-3 py-1 rounded text-[11px] font-semibold transition-colors ${
                    subLedgerFilter === 'ALL' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All Transactions ({transactions.length})
                </button>
                <button
                  onClick={() => setSubLedgerFilter('PRINCIPAL')}
                  className={`px-3 py-1 rounded text-[11px] font-semibold transition-colors ${
                    subLedgerFilter === 'PRINCIPAL' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Principal Only
                </button>
                <button
                  onClick={() => setSubLedgerFilter('INCOME')}
                  className={`px-3 py-1 rounded text-[11px] font-semibold transition-colors ${
                    subLedgerFilter === 'INCOME' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Income Only
                </button>
              </div>
            </div>

            <span className="text-[11px] text-slate-400 font-mono">
              UFIPA § 501/502 50/50 Fee Split Active
            </span>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950 text-slate-400 border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Description & Statutory Allocation</th>
                  <th className="py-2.5 px-3">Court Schedule</th>
                  <th className="py-2.5 px-3 text-right">Gross Amount</th>
                  <th className="py-2.5 px-3 text-right text-purple-300">Principal Portion</th>
                  <th className="py-2.5 px-3 text-right text-emerald-300">Income Portion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-sans">
                {filteredTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-850/50 transition-colors">
                    <td className="py-3 px-3 font-mono text-slate-400 text-[11px] whitespace-nowrap">
                      {tx.date}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-200">{tx.description}</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-amber-400/90">{getCategoryLabel(tx.category)}</span>
                        {tx.payeeOrSource && <span>• {tx.payeeOrSource}</span>}
                      </div>
                      {tx.notes && <div className="text-[10px] text-slate-500 italic mt-0.5">{tx.notes}</div>}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {tx.courtSchedule}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-medium text-slate-200">
                      {formatCurrency(tx.grossAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-purple-300 bg-purple-950/10">
                      {tx.principalPortion > 0 ? formatCurrency(tx.principalPortion) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-300 bg-emerald-950/10">
                      {tx.incomePortion > 0 ? formatCurrency(tx.incomePortion) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: COURT-READY NFAS PROBATE ACCOUNTING REPORT */}
      {viewMode === 'COURT_NFAS' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">
                National Fiduciary Accounting Standards (NFAS) Court Submission Layout
              </h3>
              <p className="text-xs text-slate-400">
                Formatted for filing in Probate Court. Standardized Summary of Account and Schedules A through F.
              </p>
            </div>
            <button
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Probate Report
            </button>
          </div>

          {/* NFAS Paper Document */}
          <div className="bg-white text-slate-950 p-8 sm:p-12 rounded-xl shadow-2xl border border-slate-300 font-serif text-xs leading-relaxed">
            <div className="max-w-4xl mx-auto space-y-8">
              {/* Heading */}
              <div className="text-center border-b-2 border-slate-900 pb-4 space-y-1">
                <div className="font-sans text-xs uppercase tracking-wider text-slate-600 font-bold">
                  In the Probate Court of the State of {trust.governingLawState}
                </div>
                <h1 className="text-lg font-black uppercase tracking-wide">
                  Fiduciary Accounting of Trustee
                </h1>
                <div className="text-sm font-bold text-slate-800">
                  IN RE THE {trust.name.toUpperCase()}
                </div>
                <div className="font-sans text-[11px] text-slate-500">
                  Accounting Period: Inception through {new Date().toLocaleDateString('en-US')}
                </div>
              </div>

              {/* SUMMARY OF ACCOUNT TABLE (NFAS STANDARD) */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold font-sans uppercase tracking-wider border-b pb-1 text-slate-800">
                  Summary of Account (National Fiduciary Accounting Standards)
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Principal Charges and Credits */}
                  <div className="space-y-2 border border-slate-300 p-4 rounded bg-slate-50 font-sans">
                    <div className="font-bold text-slate-900 border-b pb-1 text-xs uppercase">
                      I. Principal Account
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span>Schedule A: Starting Principal (Inventory)</span>
                        <span className="font-mono">{formatCurrency(summary.startingPrincipal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Schedule B: Additional Principal Receipts</span>
                        <span className="font-mono">{formatCurrency(summary.totalPrincipalReceipts)}</span>
                      </div>
                      <div className="flex justify-between text-rose-700">
                        <span>Schedule D: Disbursements of Principal</span>
                        <span className="font-mono">({formatCurrency(summary.totalPrincipalDisbursements)})</span>
                      </div>
                      <div className="flex justify-between text-rose-700">
                        <span>Schedule F: Distributions of Principal</span>
                        <span className="font-mono">({formatCurrency(summary.totalPrincipalDistributions)})</span>
                      </div>
                      <div className="border-t-2 border-slate-900 pt-1 flex justify-between font-bold text-slate-950 text-sm">
                        <span>Balance of Principal on Hand:</span>
                        <span className="font-mono">{formatCurrency(summary.endingPrincipalBalance)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Income Charges and Credits */}
                  <div className="space-y-2 border border-slate-300 p-4 rounded bg-slate-50 font-sans">
                    <div className="font-bold text-slate-900 border-b pb-1 text-xs uppercase">
                      II. Income Account
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span>Starting Income Balance</span>
                        <span className="font-mono">{formatCurrency(0)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Schedule C: Receipts of Income</span>
                        <span className="font-mono">{formatCurrency(summary.totalIncomeReceipts)}</span>
                      </div>
                      <div className="flex justify-between text-rose-700">
                        <span>Schedule E: Disbursements of Income</span>
                        <span className="font-mono">({formatCurrency(summary.totalIncomeDisbursements)})</span>
                      </div>
                      <div className="flex justify-between text-rose-700">
                        <span>Schedule F: Distributions of Net Income</span>
                        <span className="font-mono">({formatCurrency(summary.totalIncomeDistributions)})</span>
                      </div>
                      <div className="border-t-2 border-slate-900 pt-1 flex justify-between font-bold text-slate-950 text-sm">
                        <span>Balance of Income on Hand:</span>
                        <span className="font-mono">{formatCurrency(summary.endingIncomeBalance)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Total Combined Corpus */}
                <div className="p-3 bg-slate-100 rounded border border-slate-300 flex justify-between items-center font-sans font-bold text-sm">
                  <span>TOTAL TRUST ASSETS REMAINING ON HAND:</span>
                  <span className="font-mono text-base">{formatCurrency(summary.totalFiduciaryCorpus)}</span>
                </div>
              </div>

              {/* SCHEDULES BREAKDOWN */}
              <div className="space-y-4 font-sans text-xs">
                <h3 className="font-bold uppercase tracking-wider text-slate-800 border-b pb-1">
                  Itemized Fiduciary Schedules
                </h3>

                {/* Schedule B */}
                <div className="space-y-1">
                  <div className="font-bold text-slate-700">Schedule B — Receipts of Principal (Capital Gains & Realizations)</div>
                  {summary.scheduleB.length > 0 ? (
                    <div className="border rounded divide-y text-[11px]">
                      {summary.scheduleB.map(s => (
                        <div key={s.id} className="p-2 flex justify-between">
                          <span>{s.date} — {s.description} ({s.payeeOrSource})</span>
                          <span className="font-mono font-medium">{formatCurrency(s.principalPortion)}</span>
                        </div>
                      ))}
                    </div>
                  ) : <div className="text-slate-400 italic">No transactions in Schedule B</div>}
                </div>

                {/* Schedule C */}
                <div className="space-y-1">
                  <div className="font-bold text-slate-700">Schedule C — Receipts of Income (Dividends, Rents & Interest)</div>
                  {summary.scheduleC.length > 0 ? (
                    <div className="border rounded divide-y text-[11px]">
                      {summary.scheduleC.map(s => (
                        <div key={s.id} className="p-2 flex justify-between">
                          <span>{s.date} — {s.description} ({s.payeeOrSource})</span>
                          <span className="font-mono font-medium">{formatCurrency(s.incomePortion)}</span>
                        </div>
                      ))}
                    </div>
                  ) : <div className="text-slate-400 italic">No transactions in Schedule C</div>}
                </div>

                {/* Schedule E */}
                <div className="space-y-1">
                  <div className="font-bold text-slate-700">Schedule E — Disbursements of Income (Taxes, Fees & Expenses)</div>
                  {summary.scheduleE.length > 0 ? (
                    <div className="border rounded divide-y text-[11px]">
                      {summary.scheduleE.map(s => (
                        <div key={s.id} className="p-2 flex justify-between">
                          <span>{s.date} — {s.description} ({s.payeeOrSource})</span>
                          <span className="font-mono font-medium">{formatCurrency(s.incomePortion)}</span>
                        </div>
                      ))}
                    </div>
                  ) : <div className="text-slate-400 italic">No transactions in Schedule E</div>}
                </div>

                {/* Schedule F */}
                <div className="space-y-1">
                  <div className="font-bold text-slate-700">Schedule F — Distributions to Beneficiaries</div>
                  {summary.scheduleF.length > 0 ? (
                    <div className="border rounded divide-y text-[11px]">
                      {summary.scheduleF.map(s => (
                        <div key={s.id} className="p-2 flex justify-between">
                          <span>{s.date} — {s.description} ({s.payeeOrSource})</span>
                          <span className="font-mono font-medium">{formatCurrency(s.principalPortion || s.incomePortion)}</span>
                        </div>
                      ))}
                    </div>
                  ) : <div className="text-slate-400 italic">No distributions in Schedule F</div>}
                </div>
              </div>

              {/* Fiduciary Verification & Oath */}
              <div className="pt-6 border-t-2 border-slate-900 space-y-4 font-serif">
                <div className="text-xs leading-relaxed text-slate-700">
                  VERIFICATION UNDER PENALTY OF PERJURY: I, the undersigned Trustee, declare under penalty of perjury under the laws of the State of {trust.governingLawState} that the foregoing Accounting is full, true, and correct, and that it contains a complete and accurate statement of all receipts, disbursements, and distributions of Principal and Income of the Trust for the period stated.
                </div>
                <div className="pt-6 flex justify-between items-end font-sans text-xs">
                  <div>
                    <div className="border-b border-slate-800 w-64 mb-1"></div>
                    <div>{trust.entities.filter(e => e.role === 'PRIMARY_TRUSTEE').map(t => `${t.firstName} ${t.lastName}`).join(' and ')}, Trustee</div>
                  </div>
                  <div>
                    <div className="border-b border-slate-800 w-40 mb-1"></div>
                    <div>Date of Verification</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD TRANSACTION MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 text-xs text-slate-200 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-400" />
                Log Fiduciary Transaction (UFIPA Rules Engine)
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleAddTransaction} className="space-y-3.5">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Transaction Description</label>
                <input
                  type="text"
                  required
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  placeholder="e.g. Dividend payment from Apple Inc. or Real Estate Sale"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Gross Amount ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newAmount}
                    onChange={e => setNewAmount(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Date</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={e => setNewDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-200 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">UFIPA Statutory Category</label>
                <select
                  value={newCategory}
                  onChange={e => setNewCategory(e.target.value as UFIPACategory)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-200"
                >
                  <option value="INCOME_DIVIDEND">Corporate Dividend (100% Income)</option>
                  <option value="INCOME_INTEREST">Interest Income (100% Income)</option>
                  <option value="INCOME_RENT">Ordinary Rental Proceeds (100% Income)</option>
                  <option value="PRINCIPAL_PROPERTY_SALE">Asset / Stock / Real Estate Sale (100% Principal)</option>
                  <option value="PRINCIPAL_CAPITAL_GAIN">Capital Gain Distribution (100% Principal)</option>
                  <option value="PRINCIPAL_RETURN_OF_CAPITAL">Return of Capital (100% Principal)</option>
                  <option value="EXPENSE_FIDUCIARY_FEE">Fiduciary Management Fee (50% Income / 50% Principal)</option>
                  <option value="EXPENSE_CAPITAL_IMPROVEMENT">Capital Improvement (100% Principal)</option>
                  <option value="EXPENSE_PROPERTY_TAX">Property Taxes (100% Income)</option>
                  <option value="DISTRIBUTION_BENEFICIARY_INCOME">Net Income Distribution to Beneficiary</option>
                  <option value="DISTRIBUTION_BENEFICIARY_PRINCIPAL">HEMS Principal Distribution</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Payer / Payee / Custodian</label>
                <input
                  type="text"
                  value={newPayee}
                  onChange={e => setNewPayee(e.target.value)}
                  placeholder="e.g. Charles Schwab, Tenant, IRS, or Beneficiary"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-200"
                />
              </div>

              {/* Dynamic UFIPA Split Helper Note */}
              <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-[11px] text-amber-300/90 flex items-center gap-2">
                <Scale className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {newCategory === 'EXPENSE_FIDUCIARY_FEE' 
                    ? 'UFIPA § 501/502 automatically divides this fee 50% to the Income Ledger and 50% to the Principal Ledger.'
                    : newCategory.startsWith('INCOME')
                    ? 'UFIPA classifies this as 100% Income, available for distribution to primary income beneficiaries.'
                    : 'UFIPA classifies this as 100% Principal, reserved to preserve the corpus for remainder beneficiaries.'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-2 rounded bg-slate-800 text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Save & Allocate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
