import { TrustModel } from '../types/trust';

export interface TestCasePayload {
  id: string;
  name: string;
  category: 'LEGAL' | 'WORKFLOW' | 'TAX' | 'MERGER';
  description: string;
  expectedResult: 'VALID' | 'FATAL_ERROR' | 'WARNING';
  expectedErrorCodes: string[];
  trustData: TrustModel;
  assetPoolTotal: number;
}

const BASE_DEFAULTS = {
  isExecuted: false,
  includeUPIAInvestments: true,
  includeSpendthriftClause: true,
  includeDigitalAssetsClause: true,
  includeTaxApportionment: true
};

export const MOCK_TEST_DATASETS: TestCasePayload[] = [
  {
    id: 'case1_valid_b2b_estate_structure',
    name: 'Henderson Dynasty Trust (Valid B2B Professional)',
    category: 'LEGAL',
    description: 'Fully compliant multi-generation Nevada dynasty trust with corporate trustee, independent trust protector, HEMS distribution standard, and RAP savings clause.',
    expectedResult: 'VALID',
    expectedErrorCodes: [],
    assetPoolTotal: 8500000,
    trustData: {
      ...BASE_DEFAULTS,
      id: 'test-case-1-nv-dynasty',
      accountId: 'firm-nevada-wealth-law-llp',
      name: 'The Henderson Family Perpetual Dynasty Trust',
      type: 'IRREVOCABLE_ASSET_PROTECTION',
      governingLawState: 'NV',
      isProfessionalDraft: true,
      hasRAPTerminationClause: true,
      customPowers: [
        'Power to retain uninvested cash in FDIC insured institutions',
        'Power to invest in private equity and commercial real estate under UPIA prudent investor rule',
        'Power to borrow against trust corpus for liquidity without individual liability',
        'Power to decant trust assets to an updated administrative trust under NRS 163.556'
      ],
      distributionRule: {
        standard: 'HEMS',
        customClause: 'Discretionary distributions limited strictly to health, education, maintenance, and support to preserve asset protection.',
        principalSplitRule: 'UPIA_DEFAULT'
      },
      entities: [
        {
          id: 'ent-henderson-settlor',
          firstName: 'Arthur',
          lastName: 'Henderson',
          role: 'SETTLOR',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '7700 Shadow Creek Dr, Las Vegas, NV 89109'
        },
        {
          id: 'ent-nv-trust-co',
          firstName: 'Nevada State Fiduciary &',
          lastName: 'Trust Company',
          role: 'PRIMARY_TRUSTEE',
          priority: 1,
          isCorporateEntity: true,
          streetAddress: '300 S 4th St Suite 1200, Las Vegas, NV 89101'
        },
        {
          id: 'ent-henderson-successor',
          firstName: 'Northern Trust Wealth Management',
          lastName: 'NA',
          role: 'SUCCESSOR_TRUSTEE',
          priority: 2,
          isCorporateEntity: true,
          streetAddress: '50 S LaSalle St, Chicago, IL 60603'
        },
        {
          id: 'ent-henderson-ben-1',
          firstName: 'Beatrice',
          lastName: 'Henderson',
          role: 'BENEFICIARY',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '7700 Shadow Creek Dr, Las Vegas, NV 89109'
        },
        {
          id: 'ent-henderson-rem-1',
          firstName: 'The Henderson Family Foundation',
          lastName: '501(c)(3)',
          role: 'REMAINDERMAN',
          priority: 1,
          isCorporateEntity: true,
          streetAddress: '300 S 4th St, Las Vegas, NV 89101'
        }
      ]
    }
  },
  {
    id: 'case2_invalid_b2c_doctrine_of_merger_violation',
    name: 'Sole Settlor/Trustee/Beneficiary (Doctrine of Merger Fatal Violation)',
    category: 'MERGER',
    description: 'John Doe attempts to create a trust where he is sole Settlor, sole Trustee, and sole Beneficiary with no remainder beneficiaries. Under statutory trust law, legal and equitable title merge into fee simple, extinguishing the trust.',
    expectedResult: 'FATAL_ERROR',
    expectedErrorCodes: ['DOCTRINE_OF_MERGER_VIOLATION', 'MISSING_SUCCESSION_PLAN', 'MISSING_REMAINDER_BENEFICIARY'],
    assetPoolTotal: 1250000,
    trustData: {
      ...BASE_DEFAULTS,
      id: 'test-case-2-merger-violation',
      accountId: 'consumer-john-doe',
      name: 'The John Doe Self-Settled Trust',
      type: 'REVOCABLE_LIVING',
      governingLawState: 'CA',
      isProfessionalDraft: false,
      hasRAPTerminationClause: false,
      distributionRule: {
        standard: 'HEMS',
        principalSplitRule: 'UPIA_DEFAULT'
      },
      entities: [
        {
          id: 'ent-john-doe-settlor',
          firstName: 'John',
          lastName: 'Doe',
          role: 'SETTLOR',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '123 Main St, Los Angeles, CA 90012'
        },
        {
          id: 'ent-john-doe-trustee',
          firstName: 'John',
          lastName: 'Doe',
          role: 'PRIMARY_TRUSTEE',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '123 Main St, Los Angeles, CA 90012'
        },
        {
          id: 'ent-john-doe-beneficiary',
          firstName: 'John',
          lastName: 'Doe',
          role: 'BENEFICIARY',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '123 Main St, Los Angeles, CA 90012'
        }
      ]
    }
  },
  {
    id: 'case3_invalid_b2c_custom_clause_tax_exposure',
    name: 'Retail B2C Absolute Discretion (IRC § 2041 Tax Trap)',
    category: 'TAX',
    description: 'A consumer user attempts to bypass HEMS and select "Absolute Discretion" for a self-administered trust. This grants a General Power of Appointment under IRC § 2041/2514, exposing the entire trust corpus to federal gross estate taxation and creditor attachment.',
    expectedResult: 'FATAL_ERROR',
    expectedErrorCodes: ['B2C_TAX_EXPOSURE'],
    assetPoolTotal: 3400000,
    trustData: {
      ...BASE_DEFAULTS,
      id: 'test-case-3-tax-trap',
      accountId: 'consumer-robert-jones',
      name: 'The Robert Jones Family Trust',
      type: 'IRREVOCABLE_ASSET_PROTECTION',
      governingLawState: 'TX',
      isProfessionalDraft: false,
      hasRAPTerminationClause: true,
      distributionRule: {
        standard: 'ABSOLUTE_DISCRETION',
        customClause: 'Trustee has unbridled absolute discretion to distribute principal whenever desired for any reason.',
        principalSplitRule: 'UPIA_DEFAULT'
      },
      entities: [
        {
          id: 'ent-jones-settlor',
          firstName: 'Robert',
          lastName: 'Jones',
          role: 'SETTLOR',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '400 Congress Ave, Austin, TX 78701'
        },
        {
          id: 'ent-jones-trustee',
          firstName: 'Robert',
          lastName: 'Jones',
          role: 'PRIMARY_TRUSTEE',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '400 Congress Ave, Austin, TX 78701'
        },
        {
          id: 'ent-jones-successor',
          firstName: 'Michael',
          lastName: 'Jones',
          role: 'SUCCESSOR_TRUSTEE',
          priority: 2,
          isCorporateEntity: false,
          streetAddress: '500 Lamar Blvd, Austin, TX 78704'
        },
        {
          id: 'ent-jones-beneficiary',
          firstName: 'Robert',
          lastName: 'Jones Jr',
          role: 'BENEFICIARY',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '400 Congress Ave, Austin, TX 78701'
        },
        {
          id: 'ent-jones-rem',
          firstName: 'Jones Grandchildren Class Per Stirpes',
          lastName: '',
          role: 'REMAINDERMAN',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: 'Austin, TX'
        }
      ]
    }
  },
  {
    id: 'case4_missing_succession_plan',
    name: 'Missing Fiduciary Succession Plan',
    category: 'WORKFLOW',
    description: 'Trust defines primary trustee but completely omits successor trustees. In B2C mode, this is a fatal defect that would force an emergency probate court appointment upon vacancy. In B2B mode, it produces an advisory warning.',
    expectedResult: 'FATAL_ERROR',
    expectedErrorCodes: ['MISSING_SUCCESSION_PLAN'],
    assetPoolTotal: 1800000,
    trustData: {
      ...BASE_DEFAULTS,
      id: 'test-case-4-missing-succession',
      accountId: 'consumer-sarah-connor',
      name: 'The Connor Family Trust',
      type: 'REVOCABLE_LIVING',
      governingLawState: 'CA',
      isProfessionalDraft: false,
      hasRAPTerminationClause: false,
      distributionRule: {
        standard: 'HEMS',
        principalSplitRule: 'UPIA_DEFAULT'
      },
      entities: [
        {
          id: 'ent-connor-settlor',
          firstName: 'Sarah',
          lastName: 'Connor',
          role: 'SETTLOR',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '800 Sunset Blvd, Los Angeles, CA 90028'
        },
        {
          id: 'ent-connor-trustee',
          firstName: 'Sarah',
          lastName: 'Connor',
          role: 'PRIMARY_TRUSTEE',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '800 Sunset Blvd, Los Angeles, CA 90028'
        },
        {
          id: 'ent-connor-ben',
          firstName: 'John',
          lastName: 'Connor',
          role: 'BENEFICIARY',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '800 Sunset Blvd, Los Angeles, CA 90028'
        },
        {
          id: 'ent-connor-rem',
          firstName: 'Connor Heirs Per Stirpes',
          lastName: '',
          role: 'REMAINDERMAN',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: 'Los Angeles, CA'
        }
      ]
    }
  },
  {
    id: 'case5_gst_tax_exposure',
    name: 'Dynasty Skip-Person Portfolio Over $13.99M (GST Tax Risk)',
    category: 'TAX',
    description: 'Irrevocable dynasty trust with $24.5M in assets where beneficiaries include grandchildren (skip persons), exceeding the $13.99M federal lifetime GST tax exemption and triggering a flat 40% generation-skipping tax exposure without active formula allocation.',
    expectedResult: 'VALID',
    expectedErrorCodes: [],
    assetPoolTotal: 24500000,
    trustData: {
      ...BASE_DEFAULTS,
      id: 'test-case-5-gst-dynasty',
      accountId: 'firm-dynasty-counsel-llp',
      name: 'The Vanderbilt Multi-Generational Dynasty Trust',
      type: 'IRREVOCABLE_ASSET_PROTECTION',
      governingLawState: 'DE',
      isProfessionalDraft: true,
      hasRAPTerminationClause: true,
      distributionRule: {
        standard: 'HEMS',
        principalSplitRule: 'UPIA_DEFAULT'
      },
      entities: [
        {
          id: 'ent-settlor-van',
          firstName: 'Cornelius',
          lastName: 'Vanderbilt III',
          role: 'SETTLOR',
          priority: 1,
          isCorporateEntity: false,
          streetAddress: '1000 Fifth Ave, New York, NY 10028'
        },
        {
          id: 'ent-delaware-trust-co',
          firstName: 'Delaware Trust & Custody',
          lastName: 'Corp',
          role: 'PRIMARY_TRUSTEE',
          priority: 1,
          isCorporateEntity: true,
          streetAddress: '1201 N Market St, Wilmington, DE 19801'
        },
        {
          id: 'ent-wilmington-successor',
          firstName: 'Wilmington Trust',
          lastName: 'NA',
          role: 'SUCCESSOR_TRUSTEE',
          priority: 2,
          isCorporateEntity: true,
          streetAddress: '1100 N Market St, Wilmington, DE 19890'
        },
        {
          id: 'ent-grandchild-ben',
          firstName: 'Victoria (Grandchild Skip-Person)',
          lastName: 'Vanderbilt',
          role: 'BENEFICIARY',
          priority: 2,
          isCorporateEntity: false,
          streetAddress: '1000 Fifth Ave, New York, NY 10028'
        },
        {
          id: 'ent-dynasty-descendants-rem',
          firstName: 'Vanderbilt Descendants Generation 4 Class',
          lastName: '',
          role: 'REMAINDERMAN',
          priority: 3,
          isCorporateEntity: false,
          streetAddress: 'Wilmington, DE'
        }
      ]
    }
  }
];
