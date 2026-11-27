export class BlendedFamilyProvisions {
  /**
   * Forces mandatory lifetime income streams to the surviving spouse while freezing remainder changes.
   * Conforms strictly to IRC § 2056(b)(7) for Qualified Terminable Interest Property (QTIP).
   */
  public static getQtipSpousalClause(): string {
    return `ARTICLE VI: QUALIFIED TERMINABLE INTEREST PROPERTY (QTIP) PROVISIONS (IRC § 2056(b)(7))
Following the death of the Settlor, the surviving Spouse must receive the absolute net income generated 
by all assets of this Trust, distributed in convenient installments not less frequently than annually, 
for the remainder of the surviving Spouse's natural life. 

No individual, including the Trustee, has any power to distribute or divert any portion of this trust 
corpus to any person other than the surviving Spouse during their lifetime. All assets held in the QTIP 
corpus must be productive of income, and the surviving Spouse retains the unconditional right to compel 
the Trustee to immediately convert any unproductive or underproductive property into income-producing assets. 

Upon the surviving Spouse's death, the remaining principal corpus shall be distributed strictly and irrevocably 
to the original Remainder Beneficiaries designated by the Settlor, completely bypassing the surviving Spouse's estate.`;
  }
}
