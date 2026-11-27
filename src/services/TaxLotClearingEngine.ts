import { TaxLotModel } from '../types/trust';

export interface LotLiquidationManifest {
  lotId: string;
  sharesToSell: number;
  costBasisPerShare: number;
  estimatedGainLoss: number;
  acquisitionDate: string;
}

export class TaxLotClearingEngine {
  /**
   * Generates a tax-optimized liquidation manifest using the Minimum Tax (Min-Tax) matching framework
   * Prioritizes deepest capital losses first to shield trust beneficiaries from income tax drag
   */
  public static optimizeLiquidation(
    openLots: TaxLotModel[], 
    sharesRequested: number, 
    currentMarketPrice: number
  ): LotLiquidationManifest[] {
    const validLots = openLots.filter(l => l.status === 'OPEN');

    let sharesRemaining = sharesRequested;
    const manifest: LotLiquidationManifest[] = [];

    // Score lots by tax impact: Tax-Loss Harvesting optimization loop
    const scoredLots = validLots.map(lot => {
      const perShareGainLoss = currentMarketPrice - Number(lot.costBasisPerShare);
      return {
        ...lot,
        perShareGainLoss,
        totalLotGainLoss: Number(lot.sharesAcquired) * perShareGainLoss
      };
    }).sort((a, b) => a.perShareGainLoss - b.perShareGainLoss); // Ascending order (deepest losses first)

    // Match transaction requirements against optimized blocks
    for (const lot of scoredLots) {
      if (sharesRemaining <= 0) break;

      const lotAvailableShares = Number(lot.sharesAcquired);
      const allocation = Math.min(sharesRemaining, lotAvailableShares);
      const estimatedGainLoss = Math.round(allocation * lot.perShareGainLoss * 100) / 100;

      manifest.push({
        lotId: lot.id,
        sharesToSell: Math.round(allocation * 1000) / 1000,
        costBasisPerShare: lot.costBasisPerShare,
        estimatedGainLoss,
        acquisitionDate: lot.acquisitionDate
      });

      sharesRemaining -= allocation;
    }

    if (sharesRemaining > 0.0001) {
      throw new Error(`LIQUIDATION_FAILED: Insufficient active stock allocations. Shortfall: ${sharesRemaining.toFixed(2)} shares.`);
    }

    return manifest;
  }
}
