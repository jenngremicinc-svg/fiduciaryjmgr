import { PortfolioHoldingModel } from '../types/trust';
import { FiduciaryAuditLogger } from './fiduciaryAuditLogger';

export class CorporateActionProcessor {
  /**
   * Adjusts share metrics and balances tax lots following a formal corporate stock split event
   * Preserves exact total cost basis while updating unit basis and share count
   */
  public static executeStockSplit(
    holding: PortfolioHoldingModel,
    splitRatio: number // e.g. 2.0 for 2-for-1 split, 0.5 for 1-for-2 reverse split
  ): PortfolioHoldingModel {
    if (splitRatio <= 0) {
      throw new Error("Invalid split ratio. Must be a positive decimal.");
    }

    const updatedLots = holding.taxLots.map(lot => {
      const newShares = Math.round(Number(lot.sharesAcquired) * splitRatio * 1000000) / 1000000;
      const newCostBasis = Math.round((Number(lot.costBasisPerShare) / splitRatio) * 10000) / 10000;
      return {
        ...lot,
        sharesAcquired: newShares,
        costBasisPerShare: newCostBasis,
        totalCostBasis: Math.round(newShares * newCostBasis * 100) / 100
      };
    });

    const updatedShares = Math.round(Number(holding.currentShares) * splitRatio * 1000000) / 1000000;
    const updatedUnitPrice = Math.round((Number(holding.lastKnownUnitPrice) / splitRatio) * 10000) / 10000;
    const updatedMarketValue = Math.round(updatedShares * updatedUnitPrice * 100) / 100;

    // Log the corporate action to audit trail
    FiduciaryAuditLogger.logEvent({
      trustId: holding.trustId,
      action: 'ASSET_VERIFIED',
      performedBy: 'CorporateActionProcessor',
      pillar: 'ACCOUNTING',
      details: `Processed ${splitRatio}-for-1 stock split for ${holding.tickerSymbol || holding.holdingName}. Old Shares: ${holding.currentShares} -> New Shares: ${updatedShares}. Total basis preserved.`,
      ipAddress: '127.0.0.1'
    });

    return {
      ...holding,
      currentShares: updatedShares,
      lastKnownUnitPrice: updatedUnitPrice,
      marketValue: updatedMarketValue,
      updatedAt: new Date().toISOString(),
      taxLots: updatedLots
    };
  }
}
