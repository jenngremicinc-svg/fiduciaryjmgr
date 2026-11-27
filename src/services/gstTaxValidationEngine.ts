import { TrustModel } from '../types/trust';

export interface GstCheckResult {
  hasSkipRisk: boolean;
  score: number;
  skipBeneficiaries: string[];
  warnings: string[];
  totalAssetValue: number;
  exceedsThreshold: boolean;
  statutoryRemedy: string;
}

export class GstTaxValidationEngine {
  // 2026 Federal Lifetime Gift, Estate, and GST Tax Exemption Limit ($13,990,000)
  public static readonly GST_EXCLUSION_THRESHOLD = 13990000;

  /**
   * Assesses a trust's beneficiary generation distribution array for skip-person tax risk
   */
  public static evaluateGstRisk(trust: TrustModel, totalAssetPoolValue: number): GstCheckResult {
    const warnings: string[] = [];
    const skipBeneficiaries: string[] = [];
    let hasSkipRisk = false;
    let score = 0;

    // Identify skip persons: In family dynasty trusts, grandchildren or descendants
    // If beneficiary name contains "Grandchild", "Descendants", "Grandson", "Granddaughter" or generation delta >= 2
    for (const entity of trust.entities) {
      if (entity.role === 'BENEFICIARY' || entity.role === 'REMAINDERMAN') {
        const fullName = `${entity.firstName} ${entity.lastName}`.toLowerCase();
        const isSkipKeyword = 
          fullName.includes('descendant') || 
          fullName.includes('grand') || 
          fullName.includes('generation') ||
          (entity.priority && entity.priority >= 2);

        if (isSkipKeyword) {
          hasSkipRisk = true;
          skipBeneficiaries.push(`${entity.firstName} ${entity.lastName}`);
          warnings.push(`Skip Person Identified: Beneficiary "${entity.firstName} ${entity.lastName}" is 2+ generations below Settlor.`);
        }
      }
    }

    const exceedsThreshold = totalAssetPoolValue > this.GST_EXCLUSION_THRESHOLD;

    if (hasSkipRisk) {
      score += 50;

      if (exceedsThreshold) {
        score += 40;
        warnings.push(
          `CRITICAL GST TAX EXPOSURE: Combined trust asset valuation ($${totalAssetPoolValue.toLocaleString()}) exceeds the federal lifetime GST exemption threshold ($${this.GST_EXCLUSION_THRESHOLD.toLocaleString()}). Direct skip transfers will face a flat 40% federal generation-skipping transfer tax unless an active GST exemption allocation notice is executed.`
        );
      } else {
        warnings.push(
          `Statutory Notice: Asset valuation ($${totalAssetPoolValue.toLocaleString()}) is currently within the $13.99M exclusion cap, but timely allocation of GST exemption must be affirmatively reported on IRS Form 709 (United States Gift and Generation-Skipping Transfer Tax Return).`
        );
      }
    }

    const statutoryRemedy = exceedsThreshold
      ? 'Execute qualified severance into exempt and non-exempt trust shares (Treas. Reg. § 26.2654-1(b)) or appoint an independent trustee with formula decanting powers.'
      : 'File IRS Form 709 to allocate available lifetime GST exemption before the annual April 15 reporting deadline.';

    return {
      hasSkipRisk,
      score,
      skipBeneficiaries,
      warnings,
      totalAssetValue: totalAssetPoolValue,
      exceedsThreshold,
      statutoryRemedy
    };
  }
}
