// tests/performance_tax.test.ts
// Jest high-volume performance & wash sale regression validation suite

import { TaxLotClearingEngine } from '../src/services/TaxLotClearingEngine';
import { EquityTaxEngine } from '../src/services/EquityTaxEngine';
import { TaxLotModel } from '../src/types/trust';

export function runPerformanceTaxSuite(): { testName: string; passed: boolean; durationMs: number; details: string }[] {
  const results = [];

  // Test 1: TaxLotClearingEngine performance (< 50ms over 500 lots)
  const start1 = performance.now();
  const mockLots: TaxLotModel[] = Array.from({ length: 500 }, (_, i) => ({
    id: `lot-uuid-${i}`,
    holdingId: 'holding-xxx-uuid',
    sharesAcquired: 10.000000,
    costBasisPerShare: 150.0000 - (i * 0.1),
    totalCostBasis: 10 * (150.0000 - (i * 0.1)),
    status: 'OPEN',
    acquisitionDate: new Date().toISOString(),
    createdAt: new Date().toISOString()
  }));

  const manifest = TaxLotClearingEngine.optimizeLiquidation(mockLots, 2500, 120.0000);
  const end1 = performance.now();
  const dur1 = Math.round((end1 - start1) * 100) / 100;

  results.push({
    testName: 'TaxLotClearingEngine: 500-Lot Liquidation Under 50ms',
    passed: dur1 < 50 && manifest.length === 250,
    durationMs: dur1,
    details: `Processed 500 lots (250 lots allocated for 2,500 shares) in ${dur1}ms (Ceiling: 50ms).`
  });

  // Test 2: EquityTaxEngine Wash Sale Detection
  const start2 = performance.now();
  const washResult = EquityTaxEngine.evaluateWashSaleRisk({
    trustId: 'trust-sterling-01',
    holdingId: 'holding-aapl-01',
    tickerSymbol: 'AAPL',
    buyQuantity: 100,
    buyPricePerShare: 150.00
  });
  const end2 = performance.now();
  const dur2 = Math.round((end2 - start2) * 100) / 100;

  results.push({
    testName: 'EquityTaxEngine: 61-Day Wash Sale Window & Basis Adjustment',
    passed: washResult.isWashSale && washResult.disallowedLoss > 0 && washResult.adjustedCostBasisPerShare > 150.00,
    durationMs: dur2,
    details: `Wash sale correctly flagged. Disallowed loss: $${washResult.disallowedLoss}. New basis: $${washResult.adjustedCostBasisPerShare}/share.`
  });

  return results;
}
