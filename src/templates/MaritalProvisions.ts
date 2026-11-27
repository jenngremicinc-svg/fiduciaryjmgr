export class MaritalProvisions {
  /**
   * Compiles the dynamic allocation split logic triggered automatically upon a first spouse's death.
   * Maximizes state and federal estate tax basic exclusion amounts (AB Trust Architecture).
   */
  public static getCreditShelterAllocationLogic(): string {
    return `ARTICLE V: DEATH OF THE FIRST SPOUSE (CREDIT SHELTER / AB SUB-TRUST ALLOCATION)
Upon the death of the first Spouse to pass away, the Trustee shall divide the collective estate into 
two separate sub-trust structures:

1. THE MARITAL TRUST (Trust A): Holds the surviving Spouse’s individual property share and any community/marital 
   assets exceeding the applicable federal and state unified exclusion limits. Transfers to Trust A qualify for 
   the unlimited marital deduction under IRC § 2056, deferring all tax triggers until the surviving spouse's death.

2. THE CREDIT SHELTER TRUST (Trust B / Bypass Trust): Holds an amount exactly equal to the maximum available federal 
   and state estate tax exemption applicable at the first decedent's death. Trust B shall provide income and 
   ascertainable HEMS principal to the surviving spouse, but the underlying principal corpus is legally insulated, 
   passing to the designated remainder beneficiaries completely exempt from estate tax upon the survivor's death.`;
  }
}
