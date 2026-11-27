import { PortfolioHoldingModel } from '../types/trust';

export interface AlternativeValuationAudit {
  holdingId: string;
  assetName: string;
  calculatedValue: number;
  requiresAppraisalUpdate: boolean;
  warnings: string[];
}

export class AlternativeAssetEngine {
  // Stale appraisal boundaries defined under UPIA parameters
  public static readonly MAX_APPRAISAL_AGE_DAYS = 365;

  /**
   * Evaluates alternative asset portfolios for precise valuation tracking and compliance audits
   */
  public static auditAlternativeHolding(holding: PortfolioHoldingModel): AlternativeValuationAudit {
    const warnings: string[] = [];
    let calculatedValue = Number(holding.marketValue) || 0;
    let requiresAppraisalUpdate = false;

    if (holding.assetClass === 'INTELLECTUAL_PROPERTY' && holding.ipDetails) {
      const royalties = Number(holding.ipDetails.accruedRoyaltiesReceivable) || 0;
      calculatedValue = Number(holding.marketValue) + royalties;
      
      const lastAppraisal = new Date(holding.ipDetails.lastAppraisalDate).getTime();
      const appraisalAge = Math.floor((Date.now() - lastAppraisal) / (1000 * 60 * 60 * 24));
      
      if (appraisalAge > this.MAX_APPRAISAL_AGE_DAYS) {
        requiresAppraisalUpdate = true;
        warnings.push(`STALE_APPRAISAL (UPIA § 2): Patent/Royalty asset valuation has not undergone certified review in ${appraisalAge} days (Statutory maximum: 365 days).`);
      }

      const expiration = new Date(holding.ipDetails.expirationDate).getTime();
      const daysUntilExpiration = Math.floor((expiration - Date.now()) / (1000 * 60 * 60 * 24));
      if (daysUntilExpiration < 365 * 3) {
        warnings.push(`AMORTIZATION_NOTICE: Patent registration expires in ${Math.round(daysUntilExpiration / 365)} years. Corpus depreciation reserves should be scheduled.`);
      }
    } 
    else if (holding.assetClass === 'PRECIOUS_METALS' && holding.metalsDetails) {
      const spotPricePerOunce = Number(holding.lastKnownUnitPrice) || 2680;
      calculatedValue = Number(holding.metalsDetails.weightTroyOunces) * spotPricePerOunce;
      
      if (!holding.metalsDetails.allocatedSerialNumbers || holding.metalsDetails.allocatedSerialNumbers.length === 0) {
        warnings.push("VULNERABILITY_WARN: Physical metals ledger does not list specific allocated serial numbers. Risk of un-segregated commingled storage liability under UTC § 810.");
      }
    } 
    else if (holding.assetClass === 'PROMISSORY_NOTE' && holding.notesDetails) {
      calculatedValue = Number(holding.notesDetails.outstandingBalance);
      
      const today = new Date();
      if (new Date(holding.notesDetails.nextPaymentDueDate) < today) {
        warnings.push(`DELINQUENCY_NOTICE: Promissory note issued to ${holding.notesDetails.borrowerName} has breached scheduled payment due date (${holding.notesDetails.nextPaymentDueDate}).`);
      }
    }

    return {
      holdingId: holding.id,
      assetName: holding.holdingName,
      calculatedValue,
      requiresAppraisalUpdate,
      warnings
    };
  }
}
