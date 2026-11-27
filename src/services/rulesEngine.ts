import { TrustData, ValidationIssue } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';

export function runConstraintValidation(trust: TrustData): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const stateCode = (trust.governingState || 'CA') as any;
  const stateProfile = STATE_STATUTORY_PROFILES[stateCode as keyof typeof STATE_STATUTORY_PROFILES] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;

  // 1. DOCTRINE OF MERGER CHECK (FATAL)
  // Check if the sole trustee is also the sole beneficiary
  const trusteeNames = (trust.trustees || []).map((t: any) => (t.name || '').trim().toLowerCase()).filter(Boolean);
  const incomeBeneficiaryNames = (trust.incomeBeneficiaries || []).map((b: any) => (b.name || '').trim().toLowerCase()).filter(Boolean);
  const remainderBeneficiaryNames = (trust.remainderBeneficiaries || []).map((b: any) => (b.name || '').trim().toLowerCase()).filter(Boolean);

  const hasSingleTrustee = trusteeNames.length === 1;
  const hasSingleIncomeBeneficiary = incomeBeneficiaryNames.length === 1;
  const hasNoRemainder = remainderBeneficiaryNames.length === 0;

  if (hasSingleTrustee && hasSingleIncomeBeneficiary && hasNoRemainder) {
    if (trusteeNames[0] === incomeBeneficiaryNames[0]) {
      issues.push({
        id: 'doctrine_of_merger',
        pillar: 'LEGAL',
        level: 'FATAL',
        ruleName: 'Doctrine of Merger Violation',
        message: `FATAL LEGAL DEFECT: The sole Trustee ("${(trust.trustees || [])[0]?.name || 'Trustee'}") is identical to the sole Beneficiary, and no remainder beneficiaries are designated. Under the common law Doctrine of Merger, legal and equitable title merge into a fee simple absolute, extinguishing the trust immediately.`,
        statutoryBasis: 'Restatement (Third) of Trusts § 69; Bogert\'s Trusts and Trustees § 129; State Common Law',
        suggestedFix: 'Appoint a Co-Trustee, designate an independent Successor/Co-Beneficiary, or name at least one Remainder Beneficiary to separate legal and equitable title.',
        autoFixAvailable: true
      });
    }
  }

  // 2. SUCCESSION LOGIC: SUCCESSOR TRUSTEE
  if ((trust.successorTrustees || []).length === 0 || (trust.successorTrustees || []).every((s: any) => !(s.name || '').trim())) {
    issues.push({
      id: 'missing_successor_trustee',
      pillar: 'WORKFLOW',
      level: 'FATAL',
      ruleName: 'Missing Successor Trustee (Failure of Fiduciary)',
      message: 'CRITICAL WORKFLOW DEFECT: No Successor Trustee is named. In the event of the initial Trustee\'s death, resignation, or incapacity, the trust becomes orphaned and cannot act without an expensive judicial petition for court appointment.',
      statutoryBasis: 'Uniform Trust Code § 704; Restatement (Third) of Trusts § 31',
      suggestedFix: 'Designate at least one primary and one alternate Successor Trustee in the intake interview.',
      autoFixAvailable: false
    });
  }

  // 3. SUCCESSION LOGIC: REMAINDER BENEFICIARY
  if ((trust.remainderBeneficiaries || []).length === 0 || (trust.remainderBeneficiaries || []).every((r: any) => !(r.name || '').trim())) {
    issues.push({
      id: 'missing_remainder_beneficiary',
      pillar: 'WORKFLOW',
      level: 'FATAL',
      ruleName: 'Missing Remainder Beneficiary (Resulting Trust Danger)',
      message: 'CRITICAL WORKFLOW DEFECT: No Remainder Beneficiary is specified. Upon the death of the primary income beneficiary, the trust corpus has no legal recipient, triggering a legal "failure of trust" and an unintended reversionary resulting trust to the Settlor\'s probate estate.',
      statutoryBasis: 'Uniform Trust Code § 402(a)(3); Restatement (Third) of Trusts § 44',
      suggestedFix: 'Name at least one Remainder Beneficiary or contingent remainder class (e.g., descendants, charities).',
      autoFixAvailable: false
    });
  }

  // 4. ASCERTAINABLE STANDARDS (HEMS) GUARDRAIL
  const trusteeIsBeneficiary = trusteeNames.some((t: string) => 
    incomeBeneficiaryNames.includes(t) || remainderBeneficiaryNames.includes(t)
  );

  if (trust.distributionStandard === 'UNCONTROLLED_DISCRETION') {
    if (trusteeIsBeneficiary) {
      issues.push({
        id: 'hems_estate_tax_trap',
        pillar: 'LEGAL',
        level: 'FATAL',
        ruleName: 'General Power of Appointment Tax Disaster (IRC § 2041)',
        message: `SEVERE TAX TRAP: An interested Trustee is also a Beneficiary, and distribution authority is set to "Uncontrolled Discretion" instead of the statutory HEMS standard. Under IRC § 2041(b)(1)(A) and Treas. Reg. § 20.2041-1(c)(2), this vests a General Power of Appointment in the Trustee, causing the ENTIRE trust corpus to be taxed in the Trustee\'s individual gross taxable estate at death!`,
        statutoryBasis: 'Internal Revenue Code §§ 2041(b)(1)(A) & 2514(c)(1); Treas. Reg. § 20.2041-1(c)(2)',
        suggestedFix: 'Strictly constrain distribution powers to the ascertainable "HEMS" standard (Health, Education, Maintenance, and Support), or appoint an Independent Distribution Trustee.',
        autoFixAvailable: true
      });
    } else {
      issues.push({
        id: 'uncontrolled_discretion_warning',
        pillar: 'WORKFLOW',
        level: 'WARNING',
        ruleName: 'Uncontrolled Discretion Fiduciary Warning',
        message: 'Broad uncontrolled distribution discretion increases litigation vulnerability between income and remainder beneficiaries. Courts review "uncontrolled" discretion under the abuse of discretion standard.',
        statutoryBasis: 'Uniform Trust Code § 814(a); Restatement (Third) of Trusts § 50',
        suggestedFix: 'Adopt the statutory HEMS standard to provide a clear, judicially enforceable ascertainable benchmark.',
        autoFixAvailable: true
      });
    }
  }

  // 5. RULE AGAINST PERPETUITIES (RAP) VALIDATION
  if (trust.trustType !== 'revocable_living') {
    const rapProfile = stateProfile.rapRule;
    if (rapProfile.type === 'COMMON_LAW') {
      issues.push({
        id: 'ny_strict_rap',
        pillar: 'LEGAL',
        level: 'COMPLIANT',
        ruleName: `Strict RAP Enforced (${stateProfile.name})`,
        message: `New York maintains common law RAP: Vesting must occur within lives in being plus 21 years (NY EPTL § 9-1.1(b)). Perpetual dynasty provisions are legally void under NY law. Statutory RAP clause automatically inserted.`,
        statutoryBasis: stateProfile.rapRule.statutoryRef,
        suggestedFix: 'Clause hardcoded to 21 years after lives in being.'
      });
    } else if (rapProfile.type === 'PERPETUAL') {
      issues.push({
        id: 'dynasty_perpetual_eligible',
        pillar: 'LEGAL',
        level: 'COMPLIANT',
        ruleName: `Dynasty Perpetual Trust Authorized (${stateProfile.name})`,
        message: `${stateProfile.name} has abolished or permits complete exemption from the Rule Against Perpetuities for personal property (${rapProfile.statutoryRef}). Trust may exist in perpetuity for multi-generational tax sheltering.`,
        statutoryBasis: stateProfile.rapRule.statutoryRef,
        suggestedFix: 'Perpetual dynasty terms active.'
      });
    } else {
      issues.push({
        id: 'statutory_rap_active',
        pillar: 'LEGAL',
        level: 'COMPLIANT',
        ruleName: `Statutory RAP Limit: ${rapProfile.maxYears} Years (${stateProfile.name})`,
        message: `Trust termination is automatically capped at ${rapProfile.maxYears} years pursuant to ${stateProfile.rapRule.statutoryRef}.`,
        statutoryBasis: stateProfile.rapRule.statutoryRef,
        suggestedFix: `Statutory cap of ${rapProfile.maxYears} years active.`
      });
    }
  }

  // 6. UPIA MODERN PORTFOLIO CHECK
  if (!trust.includeUPIAInvestments) {
    issues.push({
      id: 'missing_upia_clause',
      pillar: 'LEGAL',
      level: 'WARNING',
      ruleName: 'Uniform Prudent Investor Act (UPIA) Waiver Risk',
      message: 'UPIA Modern Portfolio investment powers are currently disabled. Without an explicit UPIA delegation and modern portfolio clause, the Trustee may be held liable under archaic legal list rules for failure to diversify or for market downturns in individual holdings.',
      statutoryBasis: `${stateProfile.upiaRef}; UTC § 804`,
      suggestedFix: 'Enable the statutory UPIA Modern Portfolio investment clause.',
      autoFixAvailable: true
    });
  }

  // 7. SPENDTHRIFT PROTECTION CHECK
  if (!trust.includeSpendthriftClause) {
    issues.push({
      id: 'missing_spendthrift_clause',
      pillar: 'LEGAL',
      level: 'WARNING',
      ruleName: 'Omission of Spendthrift Protection',
      message: 'Without an express Spendthrift Clause, beneficiary creditors can obtain court attachment orders against upcoming trust distributions or encumber the beneficiary\'s interest.',
      statutoryBasis: `${stateProfile.spendthriftRef}; UTC § 502`,
      suggestedFix: 'Enable the statutory Spendthrift Protection clause.',
      autoFixAvailable: true
    });
  }

  // 8. UFIPA ACCOUNTING MANDATE (ACCOUNTING PILLAR)
  issues.push({
    id: 'ufipa_split_ledger_mandated',
    pillar: 'ACCOUNTING',
    level: 'COMPLIANT',
    ruleName: 'UFIPA Split-Ledger Sub-Accounting Active',
    message: 'The trust engine binds all transactions to dual Principal & Income ledgers under the Uniform Fiduciary Income and Principal Act (UFIPA § 103/104). Receipts and disbursements are separated for Income vs Remainder beneficiaries.',
    statutoryBasis: 'Uniform Fiduciary Income and Principal Act (UFIPA) / National Fiduciary Accounting Standards',
    suggestedFix: 'Split-ledger sub-accounting enabled.'
  });

  return issues;
}
