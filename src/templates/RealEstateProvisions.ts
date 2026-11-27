export class RealEstateProvisions {
  /**
   * Appends property-use restrictions and rent-back provisions for QPRT legal document compilation.
   * Conforms strictly to Treas. Reg. § 25.2702-5(c).
   */
  public static getQprtResidenceClause(termYears: number): string {
    return `ARTICLE II: RETAINED USE OF PERSONAL RESIDENCE (TREAS. REG. § 25.2702-5)
The Settlor transfers all right, title, and interest in the real property located at the address specified 
in Schedule A to the Trustee. The Settlor retains the absolute, un-assignable right to reside in and occupy 
the residence rent-free for a fixed term of exactly ${termYears} years. 

During this term, the Settlor shall remain directly responsible for all standard property maintenance, local 
property taxes, special assessments, and hazard insurance outlays. The Trust is statutorily prohibited from 
holding any asset other than a single personal residence and minimal cash reasonably required for six months 
of property expenses. If the Settlor survives the term, full title transfers cleanly to the heirs, and any 
continued occupancy by the Settlor shall require a formal lease agreement executed at fair market rental value.`;
  }
}
