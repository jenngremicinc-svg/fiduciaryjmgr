export class CorporateProvisions {
  /**
   * Generates IRS-compliant GRAT annuity schedules returning principal back to the Grantor.
   * Leverages the IRS Section 7520 hurdle rate under IRC § 2702.
   */
  public static getGratAnnuityClause(termYears: number, statutoryRate: number): string {
    return `ARTICLE III: GRANTOR ANNUITY RETAINED INTEREST (IRC § 2702)
This Trust is established as an irrevocable Grantor Retained Annuity Trust. The Trust shall terminate 
exactly ${termYears} years from the date of execution. In each year of the term, the Trustee shall 
disburse to the Grantor an annuity payment calculated using the baseline IRS Section 7520 hurdle rate 
of ${statutoryRate}%. 

This annuity payment shall be satisfied annually from trust cashflow, income, or in-kind distribution of corpus. 
No additional contributions may be made to the Trust following initial funding. Any growth, dividend accrual, 
or capital appreciation exceeding this ${statutoryRate}% target hurdle rate at the expiration of the term shall 
pass to the Remainder Beneficiaries completely free of federal gift, estate, and transfer taxation.`;
  }
}
