import { TrustModel, TrustAssetModel } from '../types/trust';

export const INITIAL_TRUST_DATA: TrustModel = {
  id: 'trust-sterling-01',
  accountId: 'acc-bay-wealth-mgmt-99',
  name: 'The Sterling Family Dynasty Trust',
  type: 'IRREVOCABLE_ASSET_PROTECTION',
  governingLawState: 'CA',
  isProfessionalDraft: false, // Default to B2C, toggleable to B2B
  isExecuted: false,
  executionDate: new Date().toISOString().split('T')[0],
  hasRAPTerminationClause: true,
  
  entities: [
    {
      id: 'ent-settlor-1',
      firstName: 'Arthur',
      lastName: 'Sterling',
      role: 'SETTLOR',
      priority: 1,
      isCorporateEntity: false,
      streetAddress: '742 Evergreen Parkway',
      city: 'San Francisco',
      state: 'CA',
      zip: '94102',
      ssnLastFour: '9844',
      encryptedSsn: '0123456789ab:cdef0123456789ab:encrypted_ssn_data_aes_256_gcm',
      kbaVerified: true
    },
    {
      id: 'ent-trustee-1',
      firstName: 'Eleanor',
      lastName: 'Sterling Vance',
      role: 'PRIMARY_TRUSTEE',
      priority: 1,
      isCorporateEntity: false,
      streetAddress: '120 Montgomery St, Suite 1800',
      city: 'San Francisco',
      state: 'CA',
      zip: '94104',
      ssnLastFour: '4410',
      encryptedSsn: '9876543210fe:dcba9876543210fe:encrypted_trustee_ssn_aes_256',
      kbaVerified: true
    },
    {
      id: 'ent-succ-1',
      firstName: 'First Fiduciary',
      lastName: 'Trust Company of California, N.A.',
      role: 'SUCCESSOR_TRUSTEE',
      priority: 1,
      isCorporateEntity: true,
      streetAddress: '555 California St',
      city: 'San Francisco',
      state: 'CA',
      zip: '94104'
    },
    {
      id: 'ent-succ-2',
      firstName: 'Julian',
      lastName: 'Vance',
      role: 'SUCCESSOR_TRUSTEE',
      priority: 2,
      isCorporateEntity: false,
      streetAddress: '880 Ocean Blvd',
      city: 'Carmel',
      state: 'CA',
      zip: '93921'
    },
    {
      id: 'ent-beneficiary-1',
      firstName: 'Eleanor',
      lastName: 'Sterling Vance',
      role: 'BENEFICIARY',
      priority: 1,
      isCorporateEntity: false,
      streetAddress: '120 Montgomery St',
      city: 'San Francisco',
      state: 'CA',
      zip: '94104'
    },
    {
      id: 'ent-remainder-1',
      firstName: 'The Living Descendants',
      lastName: 'of Eleanor Sterling Vance',
      role: 'REMAINDERMAN',
      priority: 1,
      isCorporateEntity: false,
      streetAddress: 'Per Stirpes',
      city: 'San Francisco',
      state: 'CA',
      zip: '94104'
    }
  ],
  
  distributionRule: {
    standard: 'HEMS',
    principalSplitRule: 'UPIA_DEFAULT',
    terminationAge: null,
    customClause: null
  },
  
  includeUPIAInvestments: true,
  includeSpendthriftClause: true,
  includeDigitalAssetsClause: true,
  includeTaxApportionment: true,
  trustProtectorName: 'Pacific Trust Protectors Group, LLC',

  // Specialized Structure Parameters
  crutPayoutPercentage: 7.0,
  gratTermYears: 5,
  gratHurdleRate: 5.2,
  qprtTermYears: 15,

  // Fiduciary Allowances Configuration
  allowances: [
    {
      id: 'allow-01-principal-invasion',
      trustId: 'trust-sterling-01',
      type: 'PRINCIPAL_INVASION',
      isEnabled: true,
      maxAnnualPercentage: 5.00,
      requiresAdverseConsent: false,
      createdAt: '2026-01-15T10:00:00Z'
    },
    {
      id: 'allow-02-decanting',
      trustId: 'trust-sterling-01',
      type: 'DECANTING_POWER',
      isEnabled: true,
      maxAnnualPercentage: null,
      requiresAdverseConsent: false,
      createdAt: '2026-01-15T10:00:00Z'
    },
    {
      id: 'allow-03-compensation',
      trustId: 'trust-sterling-01',
      type: 'TRUSTEE_COMPENSATION',
      isEnabled: true,
      maxAnnualPercentage: null,
      requiresAdverseConsent: false,
      createdAt: '2026-01-15T10:00:00Z'
    },
    {
      id: 'allow-04-unitrust-conv',
      trustId: 'trust-sterling-01',
      type: 'UNITRUST_CONVERSION',
      isEnabled: false,
      maxAnnualPercentage: 4.00,
      requiresAdverseConsent: true,
      createdAt: '2026-01-15T10:00:00Z'
    },
    {
      id: 'allow-05-loan',
      trustId: 'trust-sterling-01',
      type: 'LOAN_ALLOWANCE',
      isEnabled: false,
      maxAnnualPercentage: null,
      requiresAdverseConsent: true,
      createdAt: '2026-01-15T10:00:00Z'
    }
  ]
};

export const INITIAL_TRUST_ASSETS: TrustAssetModel[] = [
  {
    id: 'asset-1',
    trustId: 'trust-sterling-01',
    assetName: 'Commercial Office Suite 400 (APN: 384-192-004)',
    category: 'REAL_ESTATE',
    estimatedValue: 1250000,
    accountOrParcelNumber: 'Parcel #384-192-004',
    status: 'VERIFIED_BY_TRUSTEE',
    assignmentDocumentUrl: 's3://fiduciary-deeds/ca-sf-deed-384192004.pdf',
    verifiedAt: '2026-01-16T16:00:00Z',
    createdAt: '2026-01-15T10:00:00Z'
  },
  {
    id: 'asset-2',
    trustId: 'trust-sterling-01',
    assetName: 'Vanguard Fiduciary Index Portfolio (VTSAX / BND)',
    category: 'BROKERAGE',
    estimatedValue: 750000,
    accountOrParcelNumber: 'Acct #7892-4410',
    status: 'DOCUMENTATION_SUBMITTED',
    assignmentDocumentUrl: 's3://fiduciary-deeds/vanguard-custody-7892.pdf',
    createdAt: '2026-01-15T10:30:00Z'
  },
  {
    id: 'asset-3',
    trustId: 'trust-sterling-01',
    assetName: 'Primary Operating Checking & High-Yield Escrow',
    category: 'BANK_ACCOUNT',
    estimatedValue: 85000,
    accountOrParcelNumber: 'Acct #983-201844-01',
    status: 'PENDING_TRANSFER',
    createdAt: '2026-01-15T11:00:00Z'
  },
  {
    id: 'asset-4',
    trustId: 'trust-sterling-01',
    assetName: '100% Membership Interest in Sterling Bay Properties LLC',
    category: 'DIGITAL_ASSET',
    estimatedValue: 500000,
    accountOrParcelNumber: 'Entity ID: 2021198402',
    status: 'PENDING_TRANSFER',
    createdAt: '2026-01-15T11:15:00Z'
  }
];
