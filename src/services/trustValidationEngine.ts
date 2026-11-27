import { TrustModel, ValidationError } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';

export class TrustValidationEngine {
  /**
   * Validates a trust payload against fiduciary standards prior to document generation
   */
  public static validate(payload: TrustModel): { isValid: boolean; errors: ValidationError[] } {
    const errors: ValidationError[] = [];

    // 1. Guardrail: The Doctrine of Merger
    const settlors = payload.entities.filter(e => e.role === 'SETTLOR');
    const primaryTrustees = payload.entities.filter(e => e.role === 'PRIMARY_TRUSTEE');
    const beneficiaries = payload.entities.filter(e => e.role === 'BENEFICIARY');
    const remaindermen = payload.entities.filter(e => e.role === 'REMAINDERMAN');

    // Check single identity overlap across Settlor, Trustee, and Beneficiary
    if (settlors.length === 1 && primaryTrustees.length === 1 && beneficiaries.length === 1 && remaindermen.length === 0) {
      const settlorName = `${settlors[0].firstName} ${settlors[0].lastName}`.trim().toLowerCase();
      const trusteeName = `${primaryTrustees[0].firstName} ${primaryTrustees[0].lastName}`.trim().toLowerCase();
      const beneficiaryName = `${beneficiaries[0].firstName} ${beneficiaries[0].lastName}`.trim().toLowerCase();

      if (settlorName === trusteeName && trusteeName === beneficiaryName) {
        errors.push({
          code: 'DOCTRINE_OF_MERGER_VIOLATION',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'The same individual cannot be simultaneously the sole Settlor, sole Trustee, and sole Beneficiary without remaindermen. Under the Doctrine of Merger, legal and equitable title collapse into fee simple absolute, legally extinguishing the trust.',
          suggestedFix: 'Designate a Co-Trustee, add an independent Beneficiary, or specify a Remainder Beneficiary to maintain statutory separation of title.',
          autoFixAvailable: true
        });
      }
    }

    // 2. Guardrail: Missing Successor Infrastructure
    const successorTrustees = payload.entities.filter(e => e.role === 'SUCCESSOR_TRUSTEE');
    if (successorTrustees.length === 0) {
      errors.push({
        code: 'MISSING_SUCCESSION_PLAN',
        // Soft warning for B2B lawyers (who may name an institutional bank later), hard block for B2C consumers
        severity: payload.isProfessionalDraft ? 'WARNING' : 'FATAL',
        pillar: 'WORKFLOW',
        message: payload.isProfessionalDraft
          ? 'ADVISORY (B2B): No successor trustee is currently designated. While permitted during legal drafting, an institutional or individual fiduciary must be assigned before execution.'
          : 'FATAL DEFECT (B2C): A successor trustee must be named to prevent a catastrophic trust failure and court probate petition if the primary trustee passes away or resigns.',
        suggestedFix: 'Add at least one successor trustee in priority order.',
        autoFixAvailable: true
      });
    }

    // 3. Guardrail: Statutory State Restrictions (Rule Against Perpetuities)
    if (payload.type === 'IRREVOCABLE_ASSET_PROTECTION' || payload.type === 'ILIT') {
      const strictStates = ['CA', 'NY']; // States adhering closely to standard short RAP limits
      if (strictStates.includes(payload.governingLawState) && !payload.hasRAPTerminationClause) {
        errors.push({
          code: 'RAP_VIOLATION_RISK',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: `Irrevocable trusts governed by ${payload.governingLawState} laws must explicitly include a Rule Against Perpetuities termination safeguard (${payload.governingLawState === 'NY' ? 'Lives in being + 21 yrs under NY EPTL § 9-1.1' : '90 years under Cal. Prob. Code § 21205'}).`,
          suggestedFix: 'Enable statutory RAP savings clause.',
          autoFixAvailable: true
        });
      }
    }

    // 4. Guardrail: B2C Distribution Standardization
    if (!payload.isProfessionalDraft) {
      if (payload.distributionRule.standard !== 'HEMS') {
        errors.push({
          code: 'B2C_TAX_EXPOSURE',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'Custom distribution standards are restricted for retail users. Please utilize the standard HEMS (Health, Education, Maintenance, Support) model to prevent adverse estate tax triggers under IRC § 2041.',
          suggestedFix: 'Revert to HEMS Safe Harbor standard or switch to B2B Professional Mode.',
          autoFixAvailable: true
        });
      }
    } else {
      // In B2B mode, if non-HEMS is selected, issue professional fiduciary caution
      if (payload.distributionRule.standard === 'ABSOLUTE_DISCRETION') {
        errors.push({
          code: 'B2B_DISCRETION_CAUTION',
          severity: 'WARNING',
          pillar: 'LEGAL',
          message: 'PROFESSIONAL NOTICE: Absolute Discretion granted to an interested beneficiary-trustee will trigger IRS gross estate tax inclusion under IRC § 2041 unless an Independent Distribution Trustee is appointed.',
          suggestedFix: 'Appoint an Independent Distribution Trustee or restrict interested trustee to HEMS standard.'
        });
      }
    }

    // 5. Guardrail: Remainder Infrastructure
    if (remaindermen.length === 0) {
      errors.push({
        code: 'MISSING_REMAINDER_BENEFICIARY',
        severity: payload.isProfessionalDraft ? 'WARNING' : 'FATAL',
        pillar: 'WORKFLOW',
        message: 'A remainder beneficiary (or contingent remainder class) must be established to ensure clean distribution of principal upon trust termination.',
        suggestedFix: 'Add descendants per stirpes or a charitable remainder recipient.'
      });
    }

    // 6. Guardrail: Specialized Trust Structures (CRUT, GRAT, QPRT, Credit Shelter, QTIP)
    if (payload.type === 'CRUT') {
      const payout = payload.crutPayoutPercentage ?? 5;
      if (payout < 5 || payout > 50) {
        errors.push({
          code: 'CRUT_PAYOUT_OUT_OF_BOUNDS',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: `IRS STATUTORY VIOLATION (IRC § 664): Charitable Remainder Unitrust payout percentage must be between 5.0% and 50.0% (Current: ${payout}%). Values outside this corridor forfeit tax-exempt status.`,
          suggestedFix: 'Adjust payout percentage to an IRS-compliant rate between 5% and 50%.',
          autoFixAvailable: true
        });
      }

      // Charity remainder requirement
      const hasCharityRemainder = remaindermen.some(r => 
        r.isCorporateEntity || 
        r.firstName.toLowerCase().includes('charity') || 
        r.firstName.toLowerCase().includes('foundation') || 
        r.firstName.toLowerCase().includes('501(c)') ||
        r.lastName.toLowerCase().includes('foundation') ||
        r.lastName.toLowerCase().includes('charity')
      );

      if (!hasCharityRemainder && remaindermen.length > 0) {
        errors.push({
          code: 'CRUT_MISSING_CHARITABLE_REMAINDER',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'IRC § 664 MANDATE: A Charitable Remainder Unitrust must name a qualified Section 501(c)(3) charitable organization or private foundation as the ultimate remainder beneficiary.',
          suggestedFix: 'Designate a qualified 501(c)(3) entity as Remainder Beneficiary.'
        });
      }
    }

    if (payload.type === 'GRAT') {
      if (!payload.gratTermYears || payload.gratTermYears < 2) {
        errors.push({
          code: 'GRAT_INVALID_TERM',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'IRC § 2702 MANDATE: A Grantor Retained Annuity Trust (GRAT) must establish a fixed term of at least two (2) years to qualify as a valid retained interest annuity.',
          suggestedFix: 'Specify an annuity term of 2 or more years.',
          autoFixAvailable: true
        });
      }

      if (!payload.gratHurdleRate || payload.gratHurdleRate <= 0) {
        errors.push({
          code: 'GRAT_MISSING_7520_RATE',
          severity: 'FATAL',
          pillar: 'ACCOUNTING',
          message: 'IRS § 7520 Hurdle Rate Required: A GRAT requires the applicable federal mid-term interest rate locked to compute annuity discount factors.',
          suggestedFix: 'Sync with IRS Section 7520 actuarial table.',
          autoFixAvailable: true
        });
      }
    }

    if (payload.type === 'QPRT') {
      if (!payload.qprtTermYears || payload.qprtTermYears <= 0) {
        errors.push({
          code: 'QPRT_INVALID_TERM',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'Treas. Reg. § 25.2702-5 MANDATE: A Qualified Personal Residence Trust requires a defined rent-free occupancy term of years.',
          suggestedFix: 'Define fixed occupancy term (e.g., 10, 15, or 20 years).',
          autoFixAvailable: true
        });
      }
    }

    if (payload.type === 'CREDIT_SHELTER') {
      if (settlors.length < 2) {
        errors.push({
          code: 'CREDIT_SHELTER_CO_SETTLOR_REQUIRED',
          severity: 'FATAL',
          pillar: 'WORKFLOW',
          message: 'CO-SETTLOR STATUTORY REQUIREMENT: A Credit Shelter / AB Trust architecture is established for married spouses and requires two joint settlors to bind both estate tax exclusion amounts.',
          suggestedFix: 'Add the second spouse as Co-Settlor with joint tenancy rights.',
          autoFixAvailable: true
        });
      }
    }

    if (payload.type === 'QTIP') {
      if (beneficiaries.length === 0) {
        errors.push({
          code: 'QTIP_SPOUSAL_BENEFICIARY_REQUIRED',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'IRC § 2056(b)(7) MANDATE: A QTIP Trust requires a designated surviving spouse as the sole lifetime income beneficiary entitled to all net income annually.',
          suggestedFix: 'Designate surviving spouse as Primary Lifetime Income Beneficiary.'
        });
      }

      if (payload.distributionRule.standard === 'ABSOLUTE_DISCRETION') {
        errors.push({
          code: 'QTIP_INCOME_DIVERSION_RISK',
          severity: 'FATAL',
          pillar: 'LEGAL',
          message: 'QTIP STATUTORY CONFLICT: Discretionary distribution standards that permit accumulation of net income or diversion to non-spouse persons disqualify the trust from the unlimited marital deduction.',
          suggestedFix: 'Enforce mandatory annual net income distribution under IRC § 2056(b)(7).'
        });
      }
    }

    return {
      isValid: errors.filter(e => e.severity === 'FATAL').length === 0,
      errors
    };
  }
}
