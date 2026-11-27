import { PortfolioHoldingModel, TaxLotModel } from '../types/trust';

export interface FiduciaryScheduleDManifest {
  taxYear: number;
  shortTermGrossProceeds: number;
  shortTermTotalCostBasis: number;
  shortTermNetGainLoss: number;
  longTermGrossProceeds: number;
  longTermTotalCostBasis: number;
  longTermNetGainLoss: number;
  totalNetTaxableGains: number;
  estimatedTaxDrag: number;
  effectiveFiduciaryRate: number;
  statutoryBracketNotes: string;
}

export class TrustTaxReportingEngine {
  /**
   * Compiles historical sales lots data into an absolute Schedule D (IRS Form 1041) Tax Matrix
   * Handles compressed fiduciary tax brackets (top 37% / 20% capital gains plus 3.8% NIIT reached at ~$16,000)
   */
  public static compileScheduleDData(
    holdings: PortfolioHoldingModel[], 
    taxYear: number = 2026
  ): FiduciaryScheduleDManifest {
    let shortTermGrossProceeds = 0;
    let shortTermTotalCostBasis = 0;
    let longTermGrossProceeds = 0;
    let longTermTotalCostBasis = 0;

    // Scan all holdings and their tax lots
    holdings.forEach(holding => {
      if (!holding.taxLots) return;

      holding.taxLots.forEach(lot => {
        const basis = Number(lot.totalCostBasis) || 0;
        const currentVal = Number(lot.sharesAcquired) * Number(holding.lastKnownUnitPrice);
        
        // Holding period calculation
        const acqDate = new Date(lot.acquisitionDate).getTime();
        const daysHeld = Math.floor((Date.now() - acqDate) / (1000 * 60 * 60 * 24));

        if (daysHeld <= 365) {
          shortTermGrossProceeds += currentVal;
          shortTermTotalCostBasis += basis;
        } else {
          longTermGrossProceeds += currentVal;
          longTermTotalCostBasis += basis;
        }
      });
    });

    const shortTermNetGainLoss = Math.round((shortTermGrossProceeds - shortTermTotalCostBasis) * 100) / 100;
    const longTermNetGainLoss = Math.round((longTermGrossProceeds - longTermTotalCostBasis) * 100) / 100;
    const totalNetTaxableGains = shortTermNetGainLoss + longTermNetGainLoss;

    // Apply Compressed Fiduciary Tax Brackets (IRS Form 1041 rules)
    let estimatedTaxDrag = 0;
    let effectiveFiduciaryRate = 0;

    if (totalNetTaxableGains > 0) {
      // 2026 Fiduciary Compressed Bracket: Net Investment Income Tax (3.8%) applies above $15,650 threshold
      // Plus 20% max long-term rate, yielding 23.8% composite on LTCG, and up to 37% on STCG
      const stcgTax = shortTermNetGainLoss > 0 ? shortTermNetGainLoss * 0.37 : 0;
      const ltcgTax = longTermNetGainLoss > 0 ? (longTermNetGainLoss > 16000 ? longTermNetGainLoss * 0.238 : longTermNetGainLoss * 0.15) : 0;
      
      estimatedTaxDrag = Math.round((stcgTax + ltcgTax) * 100) / 100;
      effectiveFiduciaryRate = Math.round((estimatedTaxDrag / totalNetTaxableGains) * 1000) / 10;
    }

    const statutoryBracketNotes = `IRS Form 1041 Compressed Fiduciary Rates: Unlike individual taxpayers who reach the top 37% rate at $609,350, trusts and estates reach the top 37% rate and 3.8% Net Investment Income Tax (IRC § 1411) at just $15,650 of undistributed taxable income.`;

    return {
      taxYear,
      shortTermGrossProceeds: Math.round(shortTermGrossProceeds * 100) / 100,
      shortTermTotalCostBasis: Math.round(shortTermTotalCostBasis * 100) / 100,
      shortTermNetGainLoss,
      longTermGrossProceeds: Math.round(longTermGrossProceeds * 100) / 100,
      longTermTotalCostBasis: Math.round(longTermTotalCostBasis * 100) / 100,
      longTermNetGainLoss,
      totalNetTaxableGains,
      estimatedTaxDrag,
      effectiveFiduciaryRate,
      statutoryBracketNotes
    };
  }
}
