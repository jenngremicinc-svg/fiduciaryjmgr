export class CharitableProvisions {
  /**
   * Appends mandatory valuation and payment rules for a Charitable Remainder Unitrust (CRUT).
   * Enforces IRS statutory minimum 5% and maximum 50% payout rules under IRC § 664.
   */
  public static getCrutBoilerplate(payoutPercentage: number): string {
    if (payoutPercentage < 5 || payoutPercentage > 50) {
      throw new Error("IRS Compliance Error: CRUT payout percentages must be between 5% and 50%.");
    }

    return `ARTICLE IV: CHARITABLE REMAINDER UNITRUST DISTRIBUTIONS (IRC § 664)
In each taxable year of the Trust, the Trustee shall pay to the designated Income Beneficiary a Unitrust amount 
equal to exactly ${payoutPercentage}% of the net fair market value of the trust assets valued annually 
on the first business day of such year. The Unitrust amount shall be paid in equal quarterly disbursements 
exclusively from income, and to the extent income is insufficient, from principal corpus. 

The Trustee shall obtain an independent, certified fiduciary appraisal of all non-liquid assets on January 1st 
of each calendar year to establish the definitive base valuation for the annual distribution calculation.
Upon the death of the Income Beneficiary, all remaining Principal shall be distributed cleanly to 
the designated Section 501(c)(3) Charitable Organization, completely terminating the trust and securing 
the Settlor's charitable gift and estate tax deduction.`;
  }
}
