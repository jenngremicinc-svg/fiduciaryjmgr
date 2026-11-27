import { TrustData, StateJurisdiction } from '../types/trust';
import { STATE_STATUTORY_PROFILES, DEFAULT_FIDUCIARY_POWERS } from '../data/statutoryRules';

export function compileTrustAgreement(trust: TrustData): string {
  const stateCode = (trust.governingState || 'CA') as StateJurisdiction;
  const state = STATE_STATUTORY_PROFILES[stateCode] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
  const settlorsList = (trust.settlors || []).map((s: any) => s.name).join(' and ');
  const trusteesList = (trust.trustees || []).map((t: any) => t.name).join(' and ');
  const successorList = (trust.successorTrustees || []).map((s: any) => s.name).join(', failing whom ');
  const incomeList = (trust.incomeBeneficiaries || []).map((b: any) => b.name).join(', ');
  const remainderList = (trust.remainderBeneficiaries || []).map((r: any) => r.name).join(', ');

  const isRevocable = trust.trustType === 'revocable_living';

  // Distribution Standard Language
  let distributionClause = '';
  if (trust.distributionStandard === 'HEMS_STRICT') {
    distributionClause = `The Trustee shall distribute to or for the benefit of the Primary Income Beneficiary (${incomeList}) so much of the net income and, if necessary, principal of the Trust as is reasonably required for such beneficiary's Health, Education, Maintenance, and Support in their accustomed standard of living ("HEMS Standard"). 

STATUTORY TAX COMPLIANCE NOTICE: This distribution authority is strictly limited by an ascertainable standard relating to health, education, support, or maintenance within the meaning of Sections 2041(b)(1)(A) and 2514(c)(1) of the Internal Revenue Code of 1986, as amended, and Treasury Regulations § 20.2041-1(c)(2). In no event shall any Trustee exercise discretionary power to make distributions to discharge their own legal support obligations or for comfort, happiness, or unrestrained welfare.`;
  } else if (trust.distributionStandard === 'HEMS_LIBERAL') {
    distributionClause = `The Trustee may distribute net income and principal for the health, education, maintenance, and support of ${incomeList}, liberally construed in favor of maintaining the beneficiary's current station in life, taking into account other resources known to the Trustee.`;
  } else if (trust.distributionStandard === 'UNCONTROLLED_DISCRETION') {
    distributionClause = `The Trustee shall have sole, absolute, and uncontrolled discretion to pay to or apply for the benefit of ${incomeList} so much or all of the net income and principal as the Trustee deems fit. [WARNING: TAX EXPOSURE IF TRUSTEE IS BENEFICIARY]`;
  } else if (trust.distributionStandard === 'INCOME_ONLY_MANDATORY') {
    distributionClause = `The Trustee shall collect all trust receipts and, at least quarterly, distribute the entire net income of the trust to ${incomeList}. Principal may not be invaded except in an extreme medical emergency.`;
  } else {
    distributionClause = `The Trustee shall pay to ${incomeList} an annual unitrust amount equal to ${trust.unitrustPercentage || 4}% of the net fair market value of the trust assets determined annually on the first business day of the trust year, payable in equal quarterly installments.`;
  }

  // RAP Clause
  const rapClause = state.rapRule.sampleRAPClause;

  // Fiduciary Powers Section
  const powersClauses = DEFAULT_FIDUCIARY_POWERS.map((p, idx) => `Section 6.${idx + 1}. ${p.title} (${p.statutoryRef})
${p.content}`).join('\n\n');

  // Spendthrift Clause
  const spendthriftClause = trust.includeSpendthriftClause
    ? `ARTICLE VII: SPENDTHRIFT RESTRAINT (${state.spendthriftRef})
No interest in the principal or income of this Trust shall be anticipated, assigned, encumbered, pledged, or subjected to any creditor's claim, bankruptcy proceedings, attachment, or legal process before actual receipt thereof by the designated beneficiary. This restraint is an absolute condition precedent to each beneficiary's beneficial entitlement under ${state.spendthriftRef} and Uniform Trust Code § 502.`
    : `ARTICLE VII: CREDITOR PROVISIONS
The Settlor has elected to exclude express statutory spendthrift restraints.`;

  return `================================================================================
TRUST DECLARATION & FIDUCIARY INDENTURE
${trust.trustName.toUpperCase()}
Governing Jurisdiction: State of ${state.name}
Statutory Baseline: ${state.governingCodeName}
================================================================================

This Trust Declaration (the "Agreement") is made and entered into this ${new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}, by and between:

SETTLOR(S): ${settlorsList || '[Settlor Name]'}, residing at ${trust.settlors?.[0]?.address || '[Settlor Address]'} (hereinafter referred to as the "Settlor"); and

TRUSTEE(S): ${trusteesList || '[Trustee Name]'}, residing at ${trust.trustees?.[0]?.address || '[Trustee Address]'} (hereinafter referred to as the "Trustee").

RECITALS
WHEREAS, the Settlor desires to create a legal fiduciary trust for the purposes set forth herein, and has conveyed, transferred, and delivered to the Trustee the initial trust estate described in Schedule A attached hereto; and
WHEREAS, the Trustee accepts such conveyance and agrees to hold, administer, manage, and distribute all trust assets in strict accordance with the fiduciary duties and statutory mandates of ${state.governingCodeName} and the terms of this Indenture.

NOW, THEREFORE, the parties declare and covenant as follows:

ARTICLE I: IDENTIFICATION OF PARTIES & BENEFICIARIES
Section 1.1. Settlor: ${settlorsList}.
Section 1.2. Initial Trustee: ${trusteesList}.
Section 1.3. Successor Trustees: In the event any named Trustee dies, resigns, becomes incapacitated, or ceases to act, the following shall serve as Successor Trustee in listed order of succession:
  1. ${successorList || '[Successor Trustee Name]'}
No bond or other surety shall be required of any Trustee named herein in any jurisdiction.
Section 1.4. Primary Income Beneficiaries: ${incomeList || '[Income Beneficiary]'}.
Section 1.5. Remainder Beneficiaries: Upon the death of the last surviving Primary Income Beneficiary, the remaining trust principal and accumulated income shall vest and be distributed to: ${remainderList || '[Remainder Beneficiary]'}.

ARTICLE II: TRUST NATURE & REVOCABILITY
Section 2.1. Nature of Trust: This trust is established as an ${isRevocable ? 'REVOCABLE LIVING TRUST' : 'IRREVOCABLE FIDUCIARY TRUST'}.
${isRevocable 
  ? `Section 2.2. Power of Revocation & Amendment: The Settlor explicitly reserves the right, during Settlor's lifetime and capacity, to revoke, amend, or modify this Trust in whole or in part by written instrument delivered to the Trustee pursuant to ${state.probateCodeRef}. Upon the death of the Settlor, this Trust shall become irrevocable.`
  : `Section 2.2. Absolute Irrevocability: The Settlor hereby irrevocably surrenders and waives all power and authority to alter, amend, revoke, or terminate this Trust or any of the terms hereof. No part of the trust principal or income shall ever revert to the Settlor.`
}

ARTICLE III: FIDUCIARY DISTRIBUTIONS (ASCERTAINABLE STANDARDS)
Section 3.1. Standard of Distribution:
${distributionClause}

ARTICLE IV: RULE AGAINST PERPETUITIES (STATUTORY SAVINGS CLAUSE)
Section 4.1. Statutory Termination Limit (${state.rapRule.statutoryRef}):
Notwithstanding any contrary provision in this Agreement, this Trust shall not violate the statutory Rule Against Perpetuities of the State of ${state.name}.
${rapClause}
Upon such mandatory termination, the Trustee shall immediately distribute all accrued income and principal outright to the persons then entitled to receive distributions under Article I hereof.

ARTICLE V: ACCOUNTING & THE PRINCIPAL / INCOME SPLIT
Section 5.1. Uniform Fiduciary Income and Principal Act:
The Trustee shall maintain dual sub-ledgers separating Principal and Income in strict conformance with the governing state's Uniform Fiduciary Income and Principal Act (UFIPA / UPAIA).
(a) Receipts of ordinary cash dividends, rents, and interest shall be credited to Income for distribution to ${incomeList}.
(b) Proceeds from asset dispositions, realized capital gains, stock splits, and liquidating distributions shall be credited to Principal for preservation for ${remainderList}.
(c) Ordinary administration expenses, ongoing property taxes, and 50% of annual trustee fiduciary compensation shall be charged against Income; capital expenditures, debt repayments, and 50% of trustee fees shall be charged against Principal.
Section 5.2. Court-Ready Accounting Standards:
Upon request of any beneficiary or order of a court having probate jurisdiction, the Trustee shall render an accounting formatted in compliance with the National Fiduciary Accounting Standards (NFAS), complete with Schedules A through F.

ARTICLE VI: POWERS OF TRUSTEE (UPIA & STATUTORY AUTHORITY)
The Trustee shall have all powers conferred upon trustees by ${state.probateCodeRef} and the Uniform Trust Code, exercisable in a fiduciary capacity:

${powersClauses}

${spendthriftClause}

ARTICLE VIII: GOVERNING LAW & JURISDICTION
This Agreement and the legal relations of the parties shall be governed, construed, and enforced exclusively in accordance with the laws of the State of ${state.name}.

IN WITNESS WHEREOF, the Settlor and the Trustee have executed this Trust Indenture on the date first written above.

_________________________________________
${settlorsList}
Settlor

_________________________________________
${trusteesList}
Trustee

================================================================================
STATE-SPECIFIC NOTARIAL ACKNOWLEDGMENT & ATTESTATION
State of ${state.name} )
County of ____________ ) ss.

On this _____ day of _______________, 20____, before me, the undersigned Notary Public, personally appeared ${settlorsList} and ${trusteesList}, known to me (or satisfactorily proven) to be the persons whose names are subscribed to the within instrument, and acknowledged that they executed the same for the purposes therein contained.

Requirement: ${state.notaryRequirement}

Witness my hand and official seal.

_________________________________________
Notary Public, State of ${state.name}
My Commission Expires: ___________________
[NOTARIAL SEAL]
`;
}

export function compileCertificationOfTrust(trust: TrustData): string {
  const stateCode = (trust.governingState || 'CA') as StateJurisdiction;
  const state = STATE_STATUTORY_PROFILES[stateCode] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
  const settlorsList = (trust.settlors || []).map((s: any) => s.name).join(' and ');
  const trusteesList = (trust.trustees || []).map((t: any) => t.name).join(' and ');
  const successorList = (trust.successorTrustees || []).map((s: any) => s.name).join(', then ');

  const isRevocable = trust.trustType === 'revocable_living';

  return `================================================================================
CERTIFICATION OF TRUST
(Pursuant to ${state.certificationOfTrustRef})
CONFIDENTIAL BANKING & INSTITUTIONAL COMPLIANCE INSTRUMENT
================================================================================

TO ALL BANKS, BROKERAGE HOUSES, TITLE COMPANIES, TRANSFER AGENTS, AND FINANCIAL INSTITUTIONS:

The undersigned Trustee(s) hereby certify under penalty of perjury under the laws of the State of ${state.name} that the following statements are true, complete, and correct:

1. EXISTENCE AND TITLE OF TRUST:
The Trust known as the "${trust.trustName.toUpperCase()}" was established by written declaration dated ${new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}, and is currently in full force and effect.

2. SETTLOR(S) / GRANTOR(S):
${settlorsList || '[Settlor Name]'}

3. CURRENTLY ACTING TRUSTEE(S):
${trusteesList || '[Trustee Name]'}
Address for Official Correspondence: ${trust.trustees?.[0]?.address || '[Trustee Address]'}

4. SUCCESSOR TRUSTEE(S):
The designated Successor Trustees who have authority to act upon the death, incapacity, or resignation of the current Trustee are:
${successorList || '[Successor Trustee Name]'}

5. REVOCABILITY:
The Trust is ${isRevocable ? 'REVOCABLE. The Settlor holds full power to revoke, modify, or withdraw assets from the Trust during Settlor\'s lifetime.' : 'IRREVOCABLE. Neither the Settlor nor any beneficiary has authority to revoke, terminate, or amend the trust terms.'}

6. SIGNATURE POWERS OF TRUSTEES:
Any currently acting Trustee is authorized to act independently and bind the Trust without the joinder or consent of any other Trustee. Third parties may rely without inquiry upon the sole signature of any one acting Trustee.

7. TAX IDENTIFICATION NUMBER:
${isRevocable 
  ? 'Under Treas. Reg. § 1.671-4(b), this revocable grantor trust uses the Social Security Number of the Settlor during Settlor\'s lifetime.'
  : 'This irrevocable trust has obtained an Employer Identification Number (EIN) issued by the Internal Revenue Service.'}

8. MANNER IN WHICH ASSET TITLE MUST BE HELD:
Title to all real property, bank accounts, certificates of deposit, brokerage accounts, and business interests conveyed to this Trust must be registered exactly as follows:
"${trusteesList}, Trustee of the ${trust.trustName}, dated ${new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}"

9. POWERS OF TRUSTEE:
The Trustee possesses all statutory fiduciary powers under ${state.probateCodeRef}, including without limitation:
  • Full power to open, maintain, and close depository, savings, checking, and money market accounts.
  • Full power to buy, sell, exchange, convey, mortgage, pledge, and lease real estate and personal property.
  • Full authority to trade equities, bonds, mutual funds, and digital assets.
  • Full borrowing power and authority to encumber trust property.

10. STATUTORY PRIVACY PROTECTION:
Pursuant to ${state.certificationOfTrustRef}, this Certification is executed in lieu of disclosing the dispositive provisions of the Trust Agreement. Third parties do not have the right to demand copies of the confidential trust agreement, internal beneficiary distributions, or schedules.

11. STATUTORY IMMUNITY & THIRD-PARTY SHIELD:
Pursuant to ${state.certificationOfTrustRef}, any financial institution, title insurance company, or third party who acts in reliance upon this Certification of Trust without actual knowledge that the representations contained herein are incorrect is PROTECTED FROM ALL LIABILITY and may enforce any transaction against the trust property.

Executed under penalty of perjury on this _____ day of _______________, 20____.

_________________________________________
${trusteesList}
Trustee

STATE OF ${state.name} )
COUNTY OF ____________ ) ss.

Acknowledged before me this _____ day of _______________, 20____, by ${trusteesList}.

_________________________________________
Notary Public, State of ${state.name}
`;
}

export function compileInstitutionalTransferLetter(trust: TrustData, institutionName: string, accountDetails: string): string {
  const stateCode = (trust.governingState || 'CA') as StateJurisdiction;
  const state = STATE_STATUTORY_PROFILES[stateCode] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
  const trusteesList = (trust.trustees || []).map((t: any) => t.name).join(' and ');

  return `FORMAL FIDUCIARY INSTRUCTION LETTER
TO: Transfer & Custody Department
    ${institutionName}

RE: Account Retitling to Revocable/Irrevocable Trust
    Account Number(s): ${accountDetails}
    Trust Name: ${trust.trustName}
    Trust Date: ${new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US')}

Dear Fiduciary Services Officer:

Please accept this formal written instruction to transfer, re-title, and re-register the above-referenced account into the name of the Trust.

Pursuant to ${state.certificationOfTrustRef}, enclosed please find an executed and notarized Certification of Trust confirming the validity and acting authority of the Trustee.

NEW REGISTRATION TITLE:
"${trusteesList}, Trustee of the ${trust.trustName}, dated ${new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US')}"

Please update your internal records immediately. Do not liquidate or sell any underlying securities or trigger any taxable distributions; this transfer represents a mere fiduciary change of title.

Sincerely,

_________________________________________
${trusteesList}, Trustee
`;
}
