import { StateJurisdiction } from '../types/trust';

export interface StateStatutoryProfile {
  code: StateJurisdiction;
  name: string;
  governingCodeName: string;
  probateCodeRef: string;
  upiaRef: string;
  rapRule: {
    type: 'COMMON_LAW' | 'USRAP_90' | 'STATUTORY_YEARS' | 'PERPETUAL';
    maxYears?: number;
    description: string;
    statutoryRef: string;
    sampleRAPClause: string;
  };
  certificationOfTrustRef: string;
  spendthriftRef: string;
  notaryRequirement: string;
  fiduciaryPowersSummary: string[];
}

export const STATE_STATUTORY_PROFILES: Record<StateJurisdiction, StateStatutoryProfile> = {
  CA: {
    code: 'CA',
    name: 'California',
    governingCodeName: 'California Probate Code',
    probateCodeRef: 'Cal. Prob. Code §§ 15000–18201',
    upiaRef: 'Uniform Prudent Investor Act (Cal. Prob. Code §§ 16045–16054)',
    rapRule: {
      type: 'USRAP_90',
      maxYears: 90,
      description: 'Uniform Statutory Rule Against Perpetuities: 90-year wait-and-see period, or 21 years after death of life in being.',
      statutoryRef: 'Cal. Prob. Code §§ 21200–21231',
      sampleRAPClause: 'Unless sooner terminated pursuant to other provisions hereof, this Trust shall terminate ninety (90) years from the date of its creation, or twenty-one (21) years after the death of the last surviving beneficiary living at the time of execution, whichever is later, pursuant to Cal. Prob. Code § 21205.'
    },
    certificationOfTrustRef: 'Cal. Prob. Code § 18100.5',
    spendthriftRef: 'Cal. Prob. Code §§ 15300–15309',
    notaryRequirement: 'Acknowledgment before a California Notary Public with statutory all-purpose certificate (Cal. Civ. Code § 1189).',
    fiduciaryPowersSummary: [
      'Full modern portfolio investing under UPIA Cal. Prob. Code § 16047',
      'Power to sell, exchange, partition, encumber under Cal. Prob. Code § 16226',
      'Power to allocate principal and income under Cal. Uniform Fiduciary Income and Principal Act (Cal. Prob. Code §§ 16320+)',
      'Statutory power to employ agents, accountants, attorneys under § 16247'
    ]
  },
  NY: {
    code: 'NY',
    name: 'New York',
    governingCodeName: 'New York Estates, Powers and Trusts Law (EPTL)',
    probateCodeRef: 'NY EPTL Articles 7, 10, 11',
    upiaRef: 'New York Prudent Investor Act (NY EPTL § 11-2.3)',
    rapRule: {
      type: 'COMMON_LAW',
      maxYears: 21,
      description: 'Lives in being plus 21 years. New York retains strict statutory RAP limitations with no dynasty perpetuities.',
      statutoryRef: 'NY EPTL § 9-1.1(b)',
      sampleRAPClause: 'This Trust shall terminate no later than twenty-one (21) years following the death of the last survivor of all descendants of the Settlor living on the date this instrument becomes irrevocable, pursuant to NY EPTL § 9-1.1(b).'
    },
    certificationOfTrustRef: 'NY EPTL § 7-1.19 / Gen. Oblig. § 5-1502L',
    spendthriftRef: 'NY EPTL § 7-1.5 (Mandatory spendthrift protection on trust income by default)',
    notaryRequirement: 'Acknowledgment in the manner required to record a conveyance of real property in New York State (NY EPTL § 7-1.17).',
    fiduciaryPowersSummary: [
      'Fiduciary Powers Act (NY EPTL § 11-1.1)',
      'Prudent Investor Standard (NY EPTL § 11-2.3)',
      'Power to adjust between principal and income (NY EPTL § 11-2.3(b)(5))',
      'Strict prohibition against exculpatory clauses exonerating willful neglect (NY EPTL § 11-1.7)'
    ]
  },
  DE: {
    code: 'DE',
    name: 'Delaware',
    governingCodeName: 'Delaware Code Title 12 (Decedents\' Estates and Fiduciary Relations)',
    probateCodeRef: '12 Del. C. §§ 3301–3595',
    upiaRef: 'Delaware Prudent Investor Standard (12 Del. C. § 3302)',
    rapRule: {
      type: 'PERPETUAL',
      maxYears: 9999,
      description: 'Rule Against Perpetuities abolished for personal property! Dynasty trusts may exist in perpetuity (110 years for real estate).',
      statutoryRef: '12 Del. C. § 503',
      sampleRAPClause: 'Pursuant to 12 Del. C. § 503, the Rule Against Perpetuities shall not apply to personal property held in this Trust, and this Trust shall have perpetual existence, subject only to the 110-year limitation for real property held in trust.'
    },
    certificationOfTrustRef: '12 Del. C. § 3591',
    spendthriftRef: '12 Del. C. § 3536 (Delaware Qualified Dispositions in Trust Act - robust asset protection)',
    notaryRequirement: 'Notarized acknowledgment compliant with Delaware Notary Public standards.',
    fiduciaryPowersSummary: [
      'Total Return Unitrust conversions (12 Del. C. § 61-106)',
      'Directed Trustee statutes separating investment/distribution/administrative roles (12 Del. C. § 3313)',
      'Statutory virtual representation (12 Del. C. § 3547)',
      'Non-judicial settlement agreements (12 Del. C. § 3338)'
    ]
  },
  FL: {
    code: 'FL',
    name: 'Florida',
    governingCodeName: 'Florida Trust Code (Florida Statutes Chapter 736)',
    probateCodeRef: 'Fla. Stat. §§ 736.0101–736.1307',
    upiaRef: 'Florida Prudent Investor Act (Fla. Stat. § 518.11)',
    rapRule: {
      type: 'STATUTORY_YEARS',
      maxYears: 1000,
      description: 'Modern 1,000-year statutory rule for trusts created on or after July 1, 2022 (previously 360 years).',
      statutoryRef: 'Fla. Stat. § 689.225',
      sampleRAPClause: 'Pursuant to Florida Statutes § 689.225, this Trust shall terminate one thousand (1,000) years from the date of its creation, unless earlier terminated pursuant to the express terms hereof.'
    },
    certificationOfTrustRef: 'Fla. Stat. § 736.1017',
    spendthriftRef: 'Fla. Stat. § 736.0502',
    notaryRequirement: 'Must be executed with the same formalities as a Florida Last Will and Testament: signed in the presence of two subscribing witnesses and acknowledged before a notary (Fla. Stat. § 736.0403(2)(b)).',
    fiduciaryPowersSummary: [
      'General trustee powers under Fla. Stat. § 736.0815 and specific powers under § 736.0816',
      'Florida Uniform Principal and Income Act (Fla. Stat. Ch. 738)',
      'Statutory decanting provisions (Fla. Stat. § 736.04117)',
      'Notice of Trust filing upon Settlor\'s death (Fla. Stat. § 736.05055)'
    ]
  },
  TX: {
    code: 'TX',
    name: 'Texas',
    governingCodeName: 'Texas Property Code Title 9 (Texas Trust Code)',
    probateCodeRef: 'Tex. Prop. Code §§ 111.001–124.002',
    upiaRef: 'Texas Uniform Prudent Investor Act (Tex. Prop. Code § 117.001+)',
    rapRule: {
      type: 'STATUTORY_YEARS',
      maxYears: 300,
      description: '300-year statutory rule against perpetuities (updated effective Sept 1, 2021).',
      statutoryRef: 'Tex. Prop. Code § 112.036',
      sampleRAPClause: 'In accordance with Texas Property Code § 112.036, this Trust shall terminate no later than three hundred (300) years after the effective date of this instrument.'
    },
    certificationOfTrustRef: 'Tex. Prop. Code § 114.086',
    spendthriftRef: 'Tex. Prop. Code § 112.035',
    notaryRequirement: 'Written declaration acknowledged before a notary public or signed in accordance with Texas Property Code § 112.004.',
    fiduciaryPowersSummary: [
      'Default powers of trustee enumerated in Tex. Prop. Code § 113.001 through § 113.029',
      'Uniform Principal and Income Act (Tex. Prop. Code Ch. 116)',
      'Judicial and non-judicial modification rights (Tex. Prop. Code § 112.054)',
      'Strict statutory duty of loyalty and limitation on self-dealing (§ 113.053)'
    ]
  },
  NV: {
    code: 'NV',
    name: 'Nevada',
    governingCodeName: 'Nevada Revised Statutes (NRS Chapters 163 & 166)',
    probateCodeRef: 'NRS 163.001–163.620 & NRS Chapter 166',
    upiaRef: 'Nevada Uniform Prudent Investor Act (NRS 164.700–164.775)',
    rapRule: {
      type: 'STATUTORY_YEARS',
      maxYears: 365,
      description: '365-year dynasty trust statutory limit under Nevada constitutional amendment and statutes.',
      statutoryRef: 'NRS 111.1031',
      sampleRAPClause: 'Pursuant to NRS 111.1031, this Trust shall terminate no later than three hundred sixty-five (365) years from the date of creation of this Trust.'
    },
    certificationOfTrustRef: 'NRS 163.0017',
    spendthriftRef: 'NRS Chapter 166 (Nevada Spendthrift Trust Act - 2-year seasoning for asset protection)',
    notaryRequirement: 'Acknowledgment conforming with NRS 240.166 or unsworn declaration under NRS 53.045.',
    fiduciaryPowersSummary: [
      'Broad trustee powers under NRS 163.265 to 163.410',
      'Nevada Uniform Principal and Income Act (NRS 164.780+)',
      'Directed trust protections for investment advisors and trust protectors (NRS 163.553)',
      'No state fiduciary income taxation on retained earnings'
    ]
  },
  WY: {
    code: 'WY',
    name: 'Wyoming',
    governingCodeName: 'Wyoming Uniform Trust Code',
    probateCodeRef: 'Wyo. Stat. Ann. §§ 4-10-101–4-10-1111',
    upiaRef: 'Wyoming Uniform Prudent Investor Act (Wyo. Stat. Ann. §§ 4-10-901+)',
    rapRule: {
      type: 'STATUTORY_YEARS',
      maxYears: 1000,
      description: '1,000-year statutory rule for qualified dynasty trusts.',
      statutoryRef: 'Wyo. Stat. Ann. § 34-1-139',
      sampleRAPClause: 'Pursuant to Wyoming Statutes § 34-1-139, this Trust shall terminate one thousand (1,000) years after the date of execution hereof.'
    },
    certificationOfTrustRef: 'Wyo. Stat. Ann. § 4-10-1013',
    spendthriftRef: 'Wyo. Stat. Ann. § 4-10-501 (Qualified Spendthrift Trust Act)',
    notaryRequirement: 'Acknowledgment before a notary public pursuant to Wyoming Uniform Law on Notarial Acts.',
    fiduciaryPowersSummary: [
      'Statutory powers under Wyo. Stat. § 4-10-816',
      'Wyoming Principal and Income Act (Wyo. Stat. § 2-3-801+)',
      'Regulated and unregulated Private Family Trust Companies (PTCs)',
      'Statutory trust protector provisions (Wyo. Stat. § 4-10-710)'
    ]
  },
  IL: {
    code: 'IL',
    name: 'Illinois',
    governingCodeName: 'Illinois Trust Code (ITC)',
    probateCodeRef: '760 ILCS 3/101–3/1506',
    upiaRef: 'Illinois Prudent Investor Rule (760 ILCS 3/901–3/910)',
    rapRule: {
      type: 'PERPETUAL',
      maxYears: 9999,
      description: 'Perpetual trusts permitted for Qualified Perpetual Trusts (opt-out of common law RAP).',
      statutoryRef: '760 ILCS 3/1004 & 765 ILCS 305/1',
      sampleRAPClause: 'The Settlor hereby expressly declares that this Trust is intended to be a Qualified Perpetual Trust pursuant to 765 ILCS 305/1 and 760 ILCS 3/1004, and the Rule Against Perpetuities shall not apply to this Trust.'
    },
    certificationOfTrustRef: '760 ILCS 3/1013',
    spendthriftRef: '760 ILCS 3/502',
    notaryRequirement: 'Acknowledgment before a notary public authorized to administer oaths.',
    fiduciaryPowersSummary: [
      'Statutory powers of trustee under 760 ILCS 3/816',
      'Uniform Principal and Income Act (760 ILCS 15/)',
      'Comprehensive non-judicial settlement agreements (760 ILCS 3/111)',
      'Authorized trust decanting under 760 ILCS 3/1201+'
    ]
  },
  UTC_DEFAULT: {
    code: 'UTC_DEFAULT',
    name: 'Uniform Trust Code (UTC Standard)',
    governingCodeName: 'Uniform Trust Code (National Model / NCCUSL)',
    probateCodeRef: 'Uniform Trust Code §§ 101–1106',
    upiaRef: 'Uniform Prudent Investor Act (UPIA 1994)',
    rapRule: {
      type: 'USRAP_90',
      maxYears: 90,
      description: 'Uniform Statutory Rule Against Perpetuities (USRAP) 90-year wait-and-see or lives in being plus 21 years.',
      statutoryRef: 'Uniform Statutory Rule Against Perpetuities § 1',
      sampleRAPClause: 'This Trust shall terminate ninety (90) years from its inception or twenty-one (21) years after the death of the last surviving beneficiary living at its creation, whichever occurs later.'
    },
    certificationOfTrustRef: 'Uniform Trust Code § 1013',
    spendthriftRef: 'Uniform Trust Code § 502',
    notaryRequirement: 'Acknowledgment before a commissioned Notary Public.',
    fiduciaryPowersSummary: [
      'Comprehensive default trustee powers under UTC § 815 & § 816',
      'Uniform Fiduciary Income and Principal Act (UFIPA)',
      'Duty of Loyalty UTC § 802 & Duty of Impartiality UTC § 803',
      'Duty of Prudent Administration UTC § 804'
    ]
  }
};

export const DEFAULT_FIDUCIARY_POWERS = [
  {
    id: 'upia_investing',
    title: 'Power to Invest and UPIA Modern Portfolio Standard',
    statutoryRef: 'Uniform Prudent Investor Act § 2 / UTC § 804',
    content: 'To invest and reinvest the trust estate in any type of property, real or personal, including stocks, bonds, mutual funds, exchange-traded funds, private placements, real estate, and guaranteed obligations, judged in the context of the trust portfolio as a whole and as part of an overall investment strategy having risk and return objectives reasonably suited to the trust, without being restricted by statutory lists or traditional legal investment rules.'
  },
  {
    id: 'property_management',
    title: 'Power to Retain, Sell, Exchange, and Lease',
    statutoryRef: 'UTC § 816(1)-(3)',
    content: 'To retain any property received from the Settlor without liability for depreciation or loss; to sell, convey, exchange, partition, subdivide, or otherwise dispose of any trust asset at public or private sale; and to lease trust property for terms within or extending beyond the term of the trust.'
  },
  {
    id: 'principal_income_allocation',
    title: 'UFIPA Principal & Income Allocation and Adjustment Power',
    statutoryRef: 'UFIPA § 104 / UTC § 816(21)',
    content: 'To allocate receipts and disbursements between principal and income in accordance with the governing state\'s Uniform Fiduciary Income and Principal Act (UFIPA); and to exercise the statutory power to adjust between principal and income or convert to a unitrust to the extent necessary to preserve fiduciary impartiality between income and remainder beneficiaries.'
  },
  {
    id: 'hire_professionals',
    title: 'Power to Employ Agents, Attorneys, and Advisors',
    statutoryRef: 'UTC § 816(15)',
    content: 'To employ and pay reasonable compensation to accountants, attorneys, investment managers, appraisers, custodians, and other agents, and to delegate investment and administrative functions in compliance with statutory delegation standards.'
  },
  {
    id: 'borrowing_encumbrance',
    title: 'Power to Borrow and Encumber Trust Assets',
    statutoryRef: 'UTC § 816(5)',
    content: 'To borrow money from any lender, including the trustee individually, and to encumber, mortgage, or pledge trust property as security for repayment upon terms the Trustee deems prudent.'
  },
  {
    id: 'claims_litigation',
    title: 'Power to Prosecute, Defend, Settle, or Arbitrate Claims',
    statutoryRef: 'UTC § 816(14)',
    content: 'To pay, compromise, contest, arbitrate, abandon, or settle any claim or litigation asserting rights by or against the trust estate, without court intervention.'
  },
  {
    id: 'non_pro_rata_distribution',
    title: 'Power to Distribute in Cash or Kind (Non-Pro-Rata)',
    statutoryRef: 'UTC § 816(22)',
    content: 'To make distributions in divided or undivided interests, in cash or in kind, or partly in each, and to allocate specific assets to particular beneficiaries without requiring pro-rata allocation of each asset, valuing assets at fair market value on distribution date.'
  },
  {
    id: 'digital_assets',
    title: 'Power Over Digital Assets and Electronic Records',
    statutoryRef: 'Revised Uniform Fiduciary Access to Digital Assets Act (RUFADAA)',
    content: 'To access, control, manage, modify, delete, and transfer any digital device, account, email, financial portal, virtual currency wallet, and electronic communication in accordance with RUFADAA.'
  }
];
