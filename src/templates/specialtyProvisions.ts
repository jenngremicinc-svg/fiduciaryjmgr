export class SpecialtyProvisions {
  /**
   * Returns mandatory Medicaid Payback statutory clauses for First-Party Special Needs Trusts
   * Conforms strictly to 42 U.S.C. § 1396p(d)(4)(A)
   */
  public static getSpecialNeedsPaybackClause(stateName: string): string {
    return `ARTICLE VII: MEDICAID REIMBURSEMENT PROVISIONS (SPECIAL NEEDS COMPLIANCE)
Notwithstanding any provision herein to the contrary, upon the death of the Beneficiary, 
the Trustee shall first manage trust assets to explicitly satisfy statutory reimbursement paths. 
Before making any remainder asset distributions, the Trustee shall pay to the Medicaid agency 
of the State of ${stateName}, and the Medicaid agency of any other state that provided medical 
assistance to the Beneficiary, an amount equal to the total medical assistance paid on behalf 
of the Beneficiary during their lifetime under the State's Medicaid plan (Title XIX of the Social Security Act). 
No remainder beneficiary allocations shall vest until a formal release is executed by all target state health authorities.`;
  }

  /**
   * Returns strict Crummey Withdrawal Power clauses for Irrevocable Life Insurance Trusts (ILIT)
   * Enforces the standard IRS 30-day notice window for annual exclusion gift qualification
   */
  public static getIlitCrummeyClause(): string {
    return `ARTICLE IV: CRUMMEY WITHDRAWAL RIGHTS AND ANNUAL GIFT EXCLUSION
Following any transfer of property or premium contribution to this Irrevocable Trust by a Settlor, 
each current Beneficiary shall have the absolute immediate right to withdraw an amount equal to 
their pro-rata share of the asset transfer, subject to prevailing IRS annual gift tax exclusion limits 
under IRC § 2503(b). The Trustee is strictly required to provide written notice of this withdrawal right 
to each Beneficiary within three (3) business days of the contribution. This right of withdrawal is 
non-cumulative and shall completely lapse if not exercised in writing within thirty (30) days 
following the date of the notice.`;
  }

  /**
   * Returns Trust Protector amendment authority clause for multi-generation asset protection
   */
  public static getTrustProtectorClause(protectorName: string): string {
    return `ARTICLE VIII: TRUST PROTECTOR INDEPENDENT FIDUCIARY POWERS
The Settlor hereby designates ${protectorName} as Trust Protector. The Trust Protector 
shall act in a fiduciary capacity and possesses the independent power to:
(a) Amend administrative provisions of this Indenture to achieve favorable tax status;
(b) Remove any acting Trustee for cause or breach of duty;
(c) Direct or veto trust distributions to interested beneficiary-trustees;
(d) Modify governing jurisdiction to protect corpus from unforeseen state statutory liabilities.`;
  }
}
