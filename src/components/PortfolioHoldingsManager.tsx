import React, { useState } from 'react';
import { 
  TrendingUp, 
  ShieldAlert, 
  Coins, 
  FileText, 
  Landmark, 
  RefreshCw, 
  Scale, 
  DollarSign, 
  CheckCircle2, 
  AlertTriangle, 
  Layers, 
  ArrowRight, 
  Clock, 
  BarChart3, 
  Scissors, 
  FileSpreadsheet,
  Building,
  Key,
  ShieldCheck,
  Search,
  ExternalLink
} from 'lucide-react';
import { PortfolioHoldingModel, TaxLotModel, TrustModel } from '../types/trust';
import { PrudentInvestorEngine } from '../services/PrudentInvestorEngine';
import { AlternativeAssetEngine } from '../services/AlternativeAssetEngine';
import { TaxLotClearingEngine, LotLiquidationManifest } from '../services/TaxLotClearingEngine';
import { CorporateActionProcessor } from '../services/CorporateActionProcessor';
import { EquityTaxEngine } from '../services/EquityTaxEngine';
import { AlpacaMarketPipeline } from '../services/AlpacaMarketPipeline';
import { TrustTaxReportingEngine, FiduciaryScheduleDManifest } from '../services/TrustTaxReportingEngine';
import { ApexClearingPipeline, ApexOrderResult } from '../services/ApexClearingPipeline';

interface Props {
  trust: TrustModel;
  holdings: PortfolioHoldingModel[];
  setHoldings: React.Dispatch<React.SetStateAction<PortfolioHoldingModel[]>>;
}

export const PortfolioHoldingsManager: React.FC<Props> = ({
  trust,
  holdings,
  setHoldings
}) => {
  const [selectedAssetClass, setSelectedAssetClass] = useState<string>('ALL');
  const [selectedHoldingId, setSelectedHoldingId] = useState<string>(holdings[0]?.id || '');
  const [isSyncingMarket, setIsSyncingMarket] = useState(false);
  const [marketSyncStatus, setMarketSyncStatus] = useState<string | null>(null);

  // Liquidation / Tax-Lot Clearing Form State
  const [sharesToLiquidate, setSharesToLiquidate] = useState<string>('500');
  const [liquidationManifest, setLiquidationManifest] = useState<LotLiquidationManifest[] | null>(null);
  const [liquidationError, setLiquidationError] = useState<string | null>(null);
  const [apexExecutionResult, setApexExecutionResult] = useState<ApexOrderResult | null>(null);

  // Wash Sale Test Form State
  const [washBuyQty, setWashBuyQty] = useState<string>('200');
  const [washBuyPrice, setWashBuyPrice] = useState<string>('230');
  const [washResult, setWashResult] = useState<ReturnType<typeof EquityTaxEngine.evaluateWashSaleRisk> | null>(null);

  // Stock Split State
  const [splitRatio, setSplitRatio] = useState<string>('2.0');
  const [splitSuccessNotice, setSplitSuccessNotice] = useState<string | null>(null);

  // Form 1041 Schedule D Modal / View
  const [showScheduleDModal, setShowScheduleDModal] = useState(false);

  // 1. Run UPIA Prudent Investor Diversification Audit
  const upiaReport = PrudentInvestorEngine.auditPortfolioCompliance(holdings);

  const selectedHolding = holdings.find(h => h.id === selectedHoldingId) || holdings[0];
  const alternativeAudit = selectedHolding ? AlternativeAssetEngine.auditAlternativeHolding(selectedHolding) : null;

  const filteredHoldings = holdings.filter(h => {
    if (selectedAssetClass === 'ALL') return true;
    return h.assetClass === selectedAssetClass;
  });

  // Live Market Valuation Sync (Alpaca / YFinance)
  const handleMarketSync = () => {
    setIsSyncingMarket(true);
    setTimeout(() => {
      const syncResult = AlpacaMarketPipeline.syncMarketValuations(holdings);
      setHoldings(syncResult.updatedHoldings);
      setIsSyncingMarket(false);
      setMarketSyncStatus(`Updated ${syncResult.priceUpdates.length} equity positions with live market ticks.`);
      setTimeout(() => setMarketSyncStatus(null), 4000);
    }, 600);
  };

  // Min-Tax Liquidation Calculation
  const handleCalculateLiquidation = () => {
    setLiquidationError(null);
    setApexExecutionResult(null);
    if (!selectedHolding || !selectedHolding.taxLots) {
      setLiquidationError("Selected holding contains no tax-lot structures.");
      return;
    }

    try {
      const shares = parseFloat(sharesToLiquidate) || 0;
      const manifest = TaxLotClearingEngine.optimizeLiquidation(
        selectedHolding.taxLots,
        shares,
        selectedHolding.lastKnownUnitPrice
      );
      setLiquidationManifest(manifest);
    } catch (err: any) {
      setLiquidationError(err.message);
      setLiquidationManifest(null);
    }
  };

  // Execute Apex Clearing Sell Order
  const handleExecuteApexOrder = async () => {
    if (!selectedHolding || !selectedHolding.taxLots || !liquidationManifest) return;

    const shares = parseFloat(sharesToLiquidate) || 0;
    const res = await ApexClearingPipeline.executeTaxOptimizedSellOrder({
      trustId: trust.id,
      holdingId: selectedHolding.id,
      tickerSymbol: selectedHolding.tickerSymbol || 'STOCK',
      sharesToLiquidate: shares,
      currentMarketPrice: selectedHolding.lastKnownUnitPrice,
      openLots: selectedHolding.taxLots,
      apexAccountNumber: 'APEX-TRUST-984021'
    });

    setApexExecutionResult(res);
  };

  // Wash Sale Risk Check
  const handleCheckWashSale = () => {
    if (!selectedHolding || !selectedHolding.tickerSymbol) return;
    const qty = parseFloat(washBuyQty) || 0;
    const price = parseFloat(washBuyPrice) || selectedHolding.lastKnownUnitPrice;

    const res = EquityTaxEngine.evaluateWashSaleRisk({
      trustId: trust.id,
      holdingId: selectedHolding.id,
      tickerSymbol: selectedHolding.tickerSymbol,
      buyQuantity: qty,
      buyPricePerShare: price
    });
    setWashResult(res);
  };

  // Execute Stock Split
  const handleExecuteStockSplit = () => {
    if (!selectedHolding) return;
    const ratio = parseFloat(splitRatio) || 2.0;

    const updated = CorporateActionProcessor.executeStockSplit(selectedHolding, ratio);
    setHoldings(prev => prev.map(h => h.id === updated.id ? updated : h));

    setSplitSuccessNotice(`Successfully processed ${ratio}-for-1 stock split for ${selectedHolding.holdingName}!`);
    setTimeout(() => setSplitSuccessNotice(null), 4000);
  };

  const scheduleDData = TrustTaxReportingEngine.compileScheduleDData(holdings, 2026);

  return (
    <div className="space-y-6 max-w-7xl mx-auto py-6 px-4">
      
      {/* Top Banner & UPIA Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <TrendingUp className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-white font-serif">
                Institutional Asset Portfolio &amp; UPIA Engine
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                UPIA • MIN-TAX LOTS • APEX CLEARING
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Active fiduciary sub-ledger tracking equities, precious metals in Brink's vaults, patent IP royalties, and promissory notes.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleMarketSync}
              disabled={isSyncingMarket}
              className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingMarket ? 'animate-spin' : ''}`} />
              <span>Alpaca / Market Feed Sync</span>
            </button>

            <button
              onClick={() => setShowScheduleDModal(true)}
              className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow transition-all"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>IRS Form 1041 Schedule D</span>
            </button>
          </div>
        </div>

        {marketSyncStatus && (
          <div className="bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs px-3.5 py-1.5 rounded-lg flex items-center gap-2 animate-pulse">
            <CheckCircle2 className="w-4 h-4" />
            <span>{marketSyncStatus}</span>
          </div>
        )}

        {/* Live Metrics Quad */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <span className="text-[10px] font-mono uppercase text-slate-400 block mb-0.5">Total Portfolio Valuation</span>
            <div className="text-base font-bold font-mono text-emerald-400">
              ${upiaReport.totalPortfolioValue.toLocaleString()}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">Cost Basis: ${upiaReport.totalCostBasis.toLocaleString()}</span>
          </div>

          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <span className="text-[10px] font-mono uppercase text-slate-400 block mb-0.5">Unrealized Capital Gains</span>
            <div className="text-base font-bold font-mono text-amber-400">
              +${upiaReport.unrealizedGainTotal.toLocaleString()}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">
              Gain: {upiaReport.totalCostBasis > 0 ? ((upiaReport.unrealizedGainTotal / upiaReport.totalCostBasis) * 100).toFixed(1) : 0}%
            </span>
          </div>

          <div className={`p-3.5 rounded-xl border ${
            upiaReport.isCompliant 
              ? 'bg-slate-950 border-slate-800' 
              : 'bg-rose-500/10 border-rose-500/40'
          }`}>
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[10px] font-mono uppercase text-slate-400">UPIA Diversification</span>
              {upiaReport.isCompliant ? (
                <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase">COMPLIANT</span>
              ) : (
                <span className="text-[9px] font-mono text-rose-400 font-bold uppercase">WARN (&gt;20%)</span>
              )}
            </div>
            <div className={`text-base font-bold font-mono ${upiaReport.isCompliant ? 'text-slate-100' : 'text-rose-400'}`}>
              {(upiaReport.concentrationScore * 100).toFixed(1)}% Max
            </div>
            <span className="text-[10px] text-slate-500 font-mono truncate block">
              Top: {upiaReport.maxHoldingName}
            </span>
          </div>

          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <span className="text-[10px] font-mono uppercase text-slate-400 block mb-0.5">Active Asset Classes</span>
            <div className="text-base font-bold font-mono text-slate-100">
              {new Set(holdings.map(h => h.assetClass)).size} Types
            </div>
            <span className="text-[10px] text-slate-500 font-mono">
              {holdings.reduce((sum, h) => sum + (h.taxLots?.length || 0), 0)} Tracked Tax Lots
            </span>
          </div>
        </div>

        {/* UPIA Compliance Warning Banner (if breached) */}
        {!upiaReport.isCompliant && (
          <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3.5 text-xs text-rose-200 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
              <span>Fiduciary Concentration Vulnerability Detected:</span>
            </div>
            {upiaReport.violations.map((v, i) => (
              <p key={i} className="text-slate-300 text-[11px] leading-relaxed pl-5">
                {v}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Main Two-Column Asset Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Holdings Inventory */}
        <div className="lg:col-span-5 space-y-3">
          
          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            {['ALL', 'BROKERAGE', 'PRECIOUS_METALS', 'INTELLECTUAL_PROPERTY', 'PROMISSORY_NOTE'].map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedAssetClass(cat)}
                className={`px-2.5 py-1 rounded-lg font-mono text-[11px] whitespace-nowrap transition-all border ${
                  selectedAssetClass === cat 
                    ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold' 
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {cat.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          {/* Holdings List Cards */}
          <div className="space-y-2">
            {filteredHoldings.map(holding => {
              const isSelected = selectedHoldingId === holding.id;
              const weight = upiaReport.totalPortfolioValue > 0 
                ? (holding.marketValue / upiaReport.totalPortfolioValue) * 100 
                : 0;

              return (
                <div
                  key={holding.id}
                  onClick={() => setSelectedHoldingId(holding.id)}
                  className={`p-4 rounded-xl border cursor-pointer transition-all ${
                    isSelected 
                      ? 'bg-slate-800/90 border-amber-500/60 shadow-lg ring-1 ring-amber-500/30' 
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-850'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        {holding.tickerSymbol && (
                          <span className="font-mono font-bold text-xs bg-slate-950 border border-slate-700 px-2 py-0.5 rounded text-amber-400">
                            {holding.tickerSymbol}
                          </span>
                        )}
                        <h4 className="font-bold text-xs text-white line-clamp-1">
                          {holding.holdingName}
                        </h4>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-1">
                        {holding.currentShares.toLocaleString()} Units @ ${holding.lastKnownUnitPrice.toLocaleString()}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-mono font-bold text-xs text-emerald-400">
                        ${holding.marketValue.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        Weight: {weight.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                    <span className="uppercase">{holding.assetClass.replace(/_/g, ' ')}</span>
                    <span>Source: {holding.pricingSource}</span>
                    <span>{holding.taxLots?.length || 0} Lots</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Holding Detail & Operational Engines */}
        <div className="lg:col-span-7 space-y-5">
          
          {selectedHolding && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
              
              {/* Holding Header */}
              <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    {selectedHolding.tickerSymbol && (
                      <span className="text-sm font-mono font-bold bg-amber-500/10 border border-amber-500/30 text-amber-400 px-2.5 py-0.5 rounded-lg">
                        {selectedHolding.tickerSymbol}
                      </span>
                    )}
                    <h3 className="font-bold text-base text-white">
                      {selectedHolding.holdingName}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-mono">
                    Asset Class: {selectedHolding.assetClass} • Pricing Engine: {selectedHolding.pricingSource}
                  </p>
                </div>

                <div className="text-right">
                  <span className="text-xl font-bold font-mono text-emerald-400 block">
                    ${selectedHolding.marketValue.toLocaleString()}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    {selectedHolding.currentShares.toLocaleString()} shares @ ${selectedHolding.lastKnownUnitPrice.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Alternative Asset Domain Details (if present) */}
              {selectedHolding.metalsDetails && (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                    <Coins className="w-4 h-4" />
                    <span>Physical Vault Custody (Brink’s Allocated Metals Ledger)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Vault Facility ID</span>
                      <span className="text-slate-200">{selectedHolding.metalsDetails.vaultLocationId}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Net Troy Weight</span>
                      <span className="text-slate-200">{selectedHolding.metalsDetails.weightTroyOunces.toFixed(4)} oz t</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] font-mono mb-1">Physically Allocated Serial Numbers</span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedHolding.metalsDetails.allocatedSerialNumbers.map(serial => (
                        <span key={serial} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-mono text-[10px]">
                          {serial}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {selectedHolding.ipDetails && (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-400">
                    <FileText className="w-4 h-4" />
                    <span>Intellectual Property &amp; Patent Registry</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Patent / Reg Number</span>
                      <span className="text-slate-200">{selectedHolding.ipDetails.patentRegistrationNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Jurisdiction</span>
                      <span className="text-slate-200">{selectedHolding.ipDetails.jurisdiction}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Expiration Date</span>
                      <span className="text-slate-200">{selectedHolding.ipDetails.expirationDate}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Last Certified Appraisal</span>
                      <span className="text-amber-400">{selectedHolding.ipDetails.lastAppraisalDate}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Accrued Royalties Receivable</span>
                      <span className="text-emerald-400">+${selectedHolding.ipDetails.accruedRoyaltiesReceivable.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedHolding.notesDetails && (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-violet-400">
                    <Landmark className="w-4 h-4" />
                    <span>Promissory Note &amp; Fiduciary Debt Amortization</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Borrower Entity</span>
                      <span className="text-slate-200">{selectedHolding.notesDetails.borrowerName}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Annual Interest Rate</span>
                      <span className="text-amber-400">{selectedHolding.notesDetails.annualInterestRate}%</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Amortization Regime</span>
                      <span className="text-slate-200">{selectedHolding.notesDetails.amortizationType}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Next Payment Due</span>
                      <span className="text-slate-200">{selectedHolding.notesDetails.nextPaymentDueDate}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Outstanding Principal Balance</span>
                      <span className="text-emerald-400">${selectedHolding.notesDetails.outstandingBalance.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Tax-Lot Ledger Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-amber-400" />
                    <span>Active Cost-Basis Tax Lots ({selectedHolding.taxLots.length})</span>
                  </h4>
                  <span className="text-[10px] font-mono text-slate-500">Method: MIN-TAX Matching</span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 text-[10px]">
                      <tr>
                        <th className="p-2.5">Lot ID</th>
                        <th className="p-2.5">Acquisition</th>
                        <th className="p-2.5 text-right">Shares</th>
                        <th className="p-2.5 text-right">Cost/Share</th>
                        <th className="p-2.5 text-right">Total Basis</th>
                        <th className="p-2.5 text-right">Unrealized Gain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300 text-[11px]">
                      {selectedHolding.taxLots.map(lot => {
                        const gain = (Number(selectedHolding.lastKnownUnitPrice) - Number(lot.costBasisPerShare)) * Number(lot.sharesAcquired);
                        return (
                          <tr key={lot.id} className="hover:bg-slate-900/40">
                            <td className="p-2.5 text-slate-400">{lot.id}</td>
                            <td className="p-2.5 text-slate-400">{new Date(lot.acquisitionDate).toLocaleDateString()}</td>
                            <td className="p-2.5 text-right font-bold">{lot.sharesAcquired.toLocaleString()}</td>
                            <td className="p-2.5 text-right">${lot.costBasisPerShare.toFixed(2)}</td>
                            <td className="p-2.5 text-right">${lot.totalCostBasis.toLocaleString()}</td>
                            <td className={`p-2.5 text-right font-bold ${gain >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {gain >= 0 ? '+' : ''}${gain.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Tax-Lot Liquidation Optimizer (Min-Tax) */}
              <div className="bg-slate-950 rounded-xl border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-white">
                    <Scale className="w-4 h-4 text-emerald-400" />
                    <span>TaxLotClearingEngine: Min-Tax Liquidation Calculator</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">&lt; 50ms Fiduciary Ceiling</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] text-slate-400 font-mono uppercase block mb-1">
                      Shares to Liquidate
                    </label>
                    <input
                      type="number"
                      value={sharesToLiquidate}
                      onChange={(e) => setSharesToLiquidate(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200 text-xs font-mono"
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      onClick={handleCalculateLiquidation}
                      className="w-full py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition-all shadow"
                    >
                      Calculate Min-Tax Lots
                    </button>
                  </div>

                  <div className="flex items-end">
                    <button
                      onClick={handleExecuteApexOrder}
                      disabled={!liquidationManifest}
                      className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs transition-all shadow disabled:opacity-40"
                    >
                      Dispatch Apex Sell Order
                    </button>
                  </div>
                </div>

                {liquidationError && (
                  <div className="text-xs text-rose-400 bg-rose-500/10 p-2.5 rounded-lg border border-rose-500/30">
                    {liquidationError}
                  </div>
                )}

                {/* Manifest Display */}
                {liquidationManifest && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <span className="text-[11px] font-semibold text-emerald-400 block">
                      Tax-Optimized Liquidation Manifest ({liquidationManifest.length} Lots Selected):
                    </span>
                    <div className="space-y-1.5">
                      {liquidationManifest.map((m, idx) => (
                        <div key={idx} className="flex items-center justify-between p-2 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono">
                          <span className="text-slate-300">Lot {m.lotId}: Sell {m.sharesToSell} shares @ ${m.costBasisPerShare}/sh</span>
                          <span className={`font-bold ${m.estimatedGainLoss >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {m.estimatedGainLoss >= 0 ? '+' : ''}${m.estimatedGainLoss.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Apex Order Result */}
                {apexExecutionResult && (
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs font-mono text-emerald-300 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>APEX CLEARING CONFIRMATION:</span>
                      <span>{apexExecutionResult.status}</span>
                    </div>
                    <div>Order ID: {apexExecutionResult.orderId}</div>
                    <div>Dispatched: {apexExecutionResult.sharesExecuted} shares @ ${apexExecutionResult.averageExecutionPrice} (${apexExecutionResult.totalProceeds.toLocaleString()})</div>
                  </div>
                )}
              </div>

              {/* Tools: Wash Sale & Corporate Stock Split Simulators */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                
                {/* Wash Sale Simulator */}
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-400" />
                      <span>IRC § 1091 Wash Sale Guard</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">61-Day Window</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div>
                      <label className="text-[9px] text-slate-400 block mb-0.5">Buy Quantity</label>
                      <input
                        type="number"
                        value={washBuyQty}
                        onChange={(e) => setWashBuyQty(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] text-slate-400 block mb-0.5">Buy Price ($)</label>
                      <input
                        type="number"
                        value={washBuyPrice}
                        onChange={(e) => setWashBuyPrice(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-200"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleCheckWashSale}
                    className="w-full py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-bold shadow transition-colors"
                  >
                    Evaluate Wash Sale Risk
                  </button>

                  {washResult && (
                    <div className={`p-2 rounded text-[11px] leading-relaxed ${
                      washResult.isWashSale 
                        ? 'bg-rose-500/10 border border-rose-500/30 text-rose-200' 
                        : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                    }`}>
                      {washResult.warnings || 'No wash sale conflict. Loss allowance clean.'}
                    </div>
                  )}
                </div>

                {/* Stock Split Simulator */}
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-amber-400" />
                      <span>Corporate Action Processor</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">Stock Splits</span>
                  </div>

                  <div className="text-xs font-mono">
                    <label className="text-[9px] text-slate-400 block mb-0.5">Split Ratio (e.g. 2.0 = 2-for-1)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={splitRatio}
                      onChange={(e) => setSplitRatio(e.target.value)}
                      className="w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-200"
                    />
                  </div>

                  <button
                    onClick={handleExecuteStockSplit}
                    className="w-full py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded text-xs font-bold shadow transition-colors"
                  >
                    Execute Corporate Stock Split
                  </button>

                  {splitSuccessNotice && (
                    <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] leading-relaxed">
                      {splitSuccessNotice}
                    </div>
                  )}
                </div>

              </div>

            </div>
          )}
        </div>

      </div>

      {/* Schedule D Modal */}
      {showScheduleDModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-2xl w-full p-6 text-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-base text-white">IRS Form 1041 Schedule D: Capital Gains &amp; Losses</h3>
                <span className="text-xs text-slate-400">Tax Year {scheduleDData.taxYear} Fiduciary Tax Matrix</span>
              </div>
              <button
                onClick={() => setShowScheduleDModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 font-mono text-xs">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="font-bold text-amber-400">PART I: SHORT-TERM CAPITAL GAINS &amp; LOSSES (&le; 1 Year)</div>
                <div className="flex justify-between text-slate-300">
                  <span>Gross Proceeds:</span>
                  <span>${scheduleDData.shortTermGrossProceeds.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Total Cost Basis:</span>
                  <span>${scheduleDData.shortTermTotalCostBasis.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-400 border-t border-slate-800 pt-1">
                  <span>Net Short-Term Gain/Loss:</span>
                  <span>${scheduleDData.shortTermNetGainLoss.toLocaleString()}</span>
                </div>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="font-bold text-sky-400">PART II: LONG-TERM CAPITAL GAINS &amp; LOSSES (&gt; 1 Year)</div>
                <div className="flex justify-between text-slate-300">
                  <span>Gross Proceeds:</span>
                  <span>${scheduleDData.longTermGrossProceeds.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Total Cost Basis:</span>
                  <span>${scheduleDData.longTermTotalCostBasis.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-400 border-t border-slate-800 pt-1">
                  <span>Net Long-Term Gain/Loss:</span>
                  <span>${scheduleDData.longTermNetGainLoss.toLocaleString()}</span>
                </div>
              </div>

              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 space-y-1.5">
                <div className="flex justify-between text-sm font-bold">
                  <span>Total Net Capital Gains:</span>
                  <span>${scheduleDData.totalNetTaxableGains.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span>Estimated Fiduciary Tax Drag (Top 37% + 3.8% NIIT):</span>
                  <span className="font-bold">${scheduleDData.estimatedTaxDrag.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Effective Fiduciary Tax Rate:</span>
                  <span>{scheduleDData.effectiveFiduciaryRate}%</span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              {scheduleDData.statutoryBracketNotes}
            </p>

            <button
              onClick={() => setShowScheduleDModal(false)}
              className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold"
            >
              Close Schedule D
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
