import { FiduciaryAuditLogger } from './fiduciaryAuditLogger';

export interface WashSaleEvaluation {
  isWashSale: boolean;
  disallowedLoss: number;
  adjustedCostBasisPerShare: number;
  warnings: string;
}

export interface RecentLossSaleRecord {
  id: string;
  trustId: string;
  tickerSymbol: string;
  saleDate: string;
  realizedLossAmount: number;
}

export class EquityTaxEngine {
  public static readonly WASH_SALE_WINDOW_DAYS = 30;

  // In-memory ledger of recent tax-loss sales within the 30-day window
  private static recentLossSales: RecentLossSaleRecord[] = [
    {
      id: 'loss-sale-01',
      trustId: 'trust-sterling-01',
      tickerSymbol: 'AAPL',
      saleDate: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString(), // Sold 12 days ago
      realizedLossAmount: 1800.00
    }
  ];

  /**
   * Evaluates a dynamic buy order for Wash Sale violations against recent lot sales under IRC § 1091
   */
  public static evaluateWashSaleRisk(params: {
    trustId: string;
    holdingId: string;
    tickerSymbol: string;
    buyQuantity: number;
    buyPricePerShare: number;
  }): WashSaleEvaluation {
    const warnings: string[] = [];
    let isWashSale = false;
    let disallowedLoss = 0;
    let adjustedCostBasisPerShare = params.buyPricePerShare;

    const trailingWindow = Date.now() - this.WASH_SALE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

    // Identify if identical ticker was sold at a loss within the preceding 30 days
    const matchingLosses = this.recentLossSales.filter(sale => 
      sale.trustId === params.trustId &&
      sale.tickerSymbol.toUpperCase() === params.tickerSymbol.toUpperCase() &&
      new Date(sale.saleDate).getTime() >= trailingWindow
    );

    if (matchingLosses.length > 0) {
      isWashSale = true;
      disallowedLoss = matchingLosses.reduce((sum, item) => sum + item.realizedLossAmount, 0);
      const perShareBasisAdjustment = params.buyQuantity > 0 ? disallowedLoss / params.buyQuantity : 0;
      adjustedCostBasisPerShare = Math.round((params.buyPricePerShare + perShareBasisAdjustment) * 100) / 100;

      warnings.push(
        `WASH_SALE_ALERT (IRC § 1091): A replacement buy order for ${params.tickerSymbol} occurred within the restricted 30-day window following a realized tax loss. The loss of $${disallowedLoss.toLocaleString()} is structurally disallowed and appended to the new lot's cost basis ($${params.buyPricePerShare} -> $${adjustedCostBasisPerShare}/share).`
      );

      // Audit log recording
      FiduciaryAuditLogger.logEvent({
        trustId: params.trustId,
        action: 'CLAUSE_OVERRIDDEN',
        performedBy: 'EquityTaxEngine',
        pillar: 'ACCOUNTING',
        details: `WASH SALE DETECTED: ${params.tickerSymbol} buy order intercepted. Disallowed loss of $${disallowedLoss.toLocaleString()} added to basis.`,
        ipAddress: '127.0.0.1'
      });
    }

    return {
      isWashSale,
      disallowedLoss,
      adjustedCostBasisPerShare,
      warnings: warnings.join(' | ')
    };
  }

  /**
   * Records a tax loss sale to monitor for future replacement wash purchases
   */
  public static recordLossSale(trustId: string, tickerSymbol: string, realizedLossAmount: number): void {
    this.recentLossSales.push({
      id: `loss-${Date.now()}`,
      trustId,
      tickerSymbol,
      saleDate: new Date().toISOString(),
      realizedLossAmount
    });
  }

  /**
   * UFIPA Compliant Dividend Ingestion Engine
   * Allocates gross payouts accurately between Income and Principal sub-ledgers
   */
  public static processIncomingDividend(params: {
    trustId: string;
    tickerSymbol: string;
    grossAmount: number;
    isCapitalGainsDistribution: boolean;
  }): { incomeAllocation: number; principalAllocation: number; courtSchedule: string } {
    // UFIPA Guideline: Ordinary cash dividends are Income; Capital Gains distributions are Principal Corpus
    const incomeAllocation = params.isCapitalGainsDistribution ? 0.00 : params.grossAmount;
    const principalAllocation = params.isCapitalGainsDistribution ? params.grossAmount : 0.00;
    const courtSchedule = params.isCapitalGainsDistribution ? 'Schedule B' : 'Schedule A';

    FiduciaryAuditLogger.logEvent({
      trustId: params.trustId,
      action: 'ASSET_VERIFIED',
      performedBy: 'EquityTaxEngine',
      pillar: 'ACCOUNTING',
      details: `DIVIDEND INGESTED for ${params.tickerSymbol}: Gross $${params.grossAmount.toLocaleString()} allocated to ${params.isCapitalGainsDistribution ? 'Principal Corpus (Capital Gains)' : 'Distributable Income (Ordinary Dividend)'} under UFIPA.`,
      ipAddress: '127.0.0.1'
    });

    return {
      incomeAllocation,
      principalAllocation,
      courtSchedule
    };
  }
}
