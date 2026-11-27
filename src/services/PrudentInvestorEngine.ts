import { PortfolioHoldingModel } from '../types/trust';

export interface DiversificationReport {
  isCompliant: boolean;
  concentrationScore: number; // Percentage of largest single asset holding (0 to 1)
  maxHoldingName: string;
  maxHoldingValue: number;
  totalPortfolioValue: number;
  totalCostBasis: number;
  unrealizedGainTotal: number;
  rebalanceActionRequired: boolean;
  violations: string[];
}

export class PrudentInvestorEngine {
  // Prudent guidelines state a single holding shouldn't dominate an institutional portfolio
  public static readonly CONCENTRATION_WARN_THRESHOLD = 0.20; // 20% Maximum limit for single equity exposure

  /**
   * Audits active trust portfolio balances against modern prudent investor diversification metrics under UPIA § 3
   */
  public static auditPortfolioCompliance(holdings: PortfolioHoldingModel[]): DiversificationReport {
    const violations: string[] = [];
    let totalPortfolioValue = 0;
    let maxHoldingValue = 0;
    let maxHoldingName = "";
    let totalCostBasis = 0;

    if (!holdings || holdings.length === 0) {
      return {
        isCompliant: true,
        concentrationScore: 0,
        maxHoldingName: 'None',
        maxHoldingValue: 0,
        totalPortfolioValue: 0,
        totalCostBasis: 0,
        unrealizedGainTotal: 0,
        rebalanceActionRequired: false,
        violations: []
      };
    }

    // Perform aggregate math tracks across entire portfolio holdings
    holdings.forEach((holding) => {
      const holdingValue = Number(holding.marketValue) || 0;
      totalPortfolioValue += holdingValue;

      if (holdingValue > maxHoldingValue) {
        maxHoldingValue = holdingValue;
        maxHoldingName = holding.holdingName;
      }

      if (holding.taxLots) {
        holding.taxLots.forEach((lot) => {
          if (lot.status === 'OPEN') {
            totalCostBasis += Number(lot.totalCostBasis) || 0;
          }
        });
      }
    });

    const concentrationScore = totalPortfolioValue > 0 ? (maxHoldingValue / totalPortfolioValue) : 0;
    const unrealizedGainTotal = totalPortfolioValue - totalCostBasis;

    // Fiduciary Constraint Rule Checks under UPIA § 3 (Diversification)
    if (concentrationScore > this.CONCENTRATION_WARN_THRESHOLD) {
      violations.push(
        `CONCENTRATION_WARN (UPIA § 3): Single asset exposure [${maxHoldingName}] represents ${(concentrationScore * 100).toFixed(1)}% of total trust portfolio value (exceeding the 20.0% prudent ceiling). This triggers structural fiduciary vulnerability under the Uniform Prudent Investor Act.`
      );
    }

    const rebalanceActionRequired = violations.length > 0;
    const isCompliant = violations.length === 0;

    return {
      isCompliant,
      concentrationScore,
      maxHoldingName,
      maxHoldingValue,
      totalPortfolioValue,
      totalCostBasis,
      unrealizedGainTotal,
      rebalanceActionRequired,
      violations
    };
  }
}
