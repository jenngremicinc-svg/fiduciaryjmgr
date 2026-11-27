export type TenantMode = 'B2C_CONSUMER' | 'B2B_PROFESSIONAL';

export interface PersonEntity {
  id: string;
  name: string;
  address?: string;
  relationship?: string;
}

export interface TrustData {
  trustName: string;
  executionDate?: string;
  governingState: StateJurisdiction;
  trustType?: any;
  settlors?: any[];
  trustees?: any[];
  successorTrustees?: any[];
  incomeBeneficiaries?: any[];
  remainderBeneficiaries?: any[];
  distributionStandard?: any;
  includeUPIAInvestments?: boolean;
  includeSpendthriftClause?: boolean;
  unitrustPercentage?: number;
}

export type TrustType = 
  | 'REVOCABLE_LIVING'
  | 'IRREVOCABLE_ASSET_PROTECTION'
  | 'SPECIAL_NEEDS'
  | 'ILIT'
  | 'CRUT'
  | 'GRAT'
  | 'QPRT'
  | 'CREDIT_SHELTER'
  | 'QTIP';

export type AllowanceType = 
  | 'PRINCIPAL_INVASION'   // Right to spend corpus principal for specific needs (5-and-5 rule)
  | 'UNITRUST_CONVERSION'  // Right to flip standard income trust into fixed % payout
  | 'DECANTING_POWER'      // Right to pour assets from old trust into modern second trust
  | 'TRUSTEE_COMPENSATION' // Right to withdraw statutory management fees directly from corpus
  | 'LOAN_ALLOWANCE';       // Right to loan money to beneficiary without market interest

export interface TrustAllowanceModel {
  id: string;
  trustId: string;
  type: AllowanceType;
  isEnabled: boolean;
  maxAnnualPercentage?: number | null; // e.g. 5.00 for 5-and-5 withdrawal rights
  requiresAdverseConsent: boolean;    // True if Trust Protector must approve
  customProvisionsText?: string | null;
  createdAt: string;
}

export type StateJurisdiction = 
  | 'CA' 
  | 'NY' 
  | 'DE' 
  | 'FL' 
  | 'TX' 
  | 'NV' 
  | 'WY' 
  | 'IL'
  | 'UTC_DEFAULT';

export type DistributionStandard = 
  | 'HEMS'
  | 'ABSOLUTE_DISCRETION'
  | 'INCOME_ONLY'
  | 'UNITRUST';

export type EntityRole = 
  | 'SETTLOR' 
  | 'PRIMARY_TRUSTEE' 
  | 'SUCCESSOR_TRUSTEE' 
  | 'BENEFICIARY' 
  | 'REMAINDERMAN';

export interface TrustEntityModel {
  id: string;
  firstName: string;
  lastName: string;
  role: EntityRole;
  priority: number; // Sequence for Successor Trustees (1st alternate, 2nd alternate)
  isCorporateEntity: boolean; // Bank or trust company for B2B
  streetAddress?: string;
  city?: string;
  state?: string;
  zip?: string;
  encryptedSsn?: string; // AES-256-GCM encrypted
  ssnLastFour?: string;
  dob?: string;
  kbaVerified?: boolean;
  kbaSessionToken?: string;
}

export interface DistributionRuleModel {
  standard: DistributionStandard;
  principalSplitRule: 'UPIA_DEFAULT' | 'UNITRUST_4_PERCENT' | 'CUSTOM_SPLIT';
  terminationAge?: number | null;
  customClause?: string | null; // Unlocked only for B2B users
}

export interface TrustModel {
  id: string;
  accountId: string;
  name: string;
  type: TrustType;
  governingLawState: StateJurisdiction;
  isProfessionalDraft: boolean; // B2B vs B2C
  isExecuted: boolean;
  executionDate?: string;
  hasRAPTerminationClause: boolean;
  
  // Relations
  entities: TrustEntityModel[];
  distributionRule: DistributionRuleModel;
  allowances?: TrustAllowanceModel[];
  
  // Specific Statutory Options
  includeUPIAInvestments: boolean;
  includeSpendthriftClause: boolean;
  includeDigitalAssetsClause: boolean;
  includeTaxApportionment: boolean;
  trustProtectorName?: string;
  customPowers?: string[];

  // Specialized Structure Parameters
  crutPayoutPercentage?: number;     // CRUT statutory 5% - 50%
  gratTermYears?: number;            // GRAT term of years
  gratHurdleRate?: number;           // IRS § 7520 rate (e.g. 5.2%)
  qprtTermYears?: number;            // QPRT rent-free term of years
}

export type AssetClass = 
  | 'BANK_ACCOUNT' 
  | 'REAL_ESTATE' 
  | 'BROKERAGE' 
  | 'DIGITAL_ASSET' 
  | 'PERSONAL_PROPERTY'
  | 'INTELLECTUAL_PROPERTY'
  | 'PRECIOUS_METALS'
  | 'PROMISSORY_NOTE';

export type PricingSource = 'ALPACA_API' | 'YFINANCE_FEED' | 'MANUAL_APPRAISAL' | 'REAL_ESTATE_AVM';
export type TaxLotStatus = 'OPEN' | 'PARTIALLY_LIQUIDATED' | 'CLOSED';
export type ClearingMethod = 'FIFO' | 'LIFO' | 'SPECIFIC_LOT' | 'MIN_TAX';
export type AmortizationType = 'AMORTIZING' | 'INTEREST_ONLY' | 'BALLOON_PAYMENT';

export interface TaxLotModel {
  id: string;
  holdingId: string;
  acquisitionDate: string;
  sharesAcquired: number;
  costBasisPerShare: number;
  totalCostBasis: number;
  status: TaxLotStatus;
  createdAt: string;
}

export interface PortfolioHoldingModel {
  id: string;
  trustId: string;
  assetClass: AssetClass;
  tickerSymbol?: string | null;
  holdingName: string;
  currentShares: number;
  lastKnownUnitPrice: number;
  marketValue: number;
  pricingSource: PricingSource;
  updatedAt: string;
  taxLots: TaxLotModel[];
  
  // Alternative Asset Sub-Ledgers
  ipDetails?: {
    subclass: 'IP_PATENT' | 'IP_ROYALTY_RIGHT';
    patentRegistrationNumber?: string;
    jurisdiction: string;
    expirationDate: string;
    lastAppraisalDate: string;
    accruedRoyaltiesReceivable: number;
  };
  metalsDetails?: {
    metalType: string;
    weightTroyOunces: number;
    vaultLocationId: string;
    allocatedSerialNumbers: string[];
  };
  notesDetails?: {
    borrowerName: string;
    principalAmount: number;
    annualInterestRate: number;
    maturityDate: string;
    amortizationType: AmortizationType;
    paymentFrequency: string;
    nextPaymentDueDate: string;
    outstandingBalance: number;
  };
}

export type FundingStatus = 
  | 'PENDING_TRANSFER' 
  | 'DOCUMENTATION_SUBMITTED' 
  | 'VERIFIED_BY_TRUSTEE' 
  | 'REJECTED';

export interface TrustAssetModel {
  id: string;
  trustId: string;
  assetName: string;
  category: AssetClass;
  estimatedValue: number;
  accountOrParcelNumber: string;
  status: FundingStatus;
  assignmentDocumentUrl?: string;
  verifiedAt?: string;
  createdAt: string;

  // Interoperability aliases
  name?: string;
  type?: any;
  valuation?: number;
  isFunded?: boolean;
  titlingStatus?: string;
  institutionName?: string;
  accountNumberMask?: string;
}

export type AuditAction = 
  | 'TRUST_CREATED' 
  | 'PII_DECRYPTED' 
  | 'CLAUSE_OVERRIDDEN' 
  | 'SIGNING_INITIATED' 
  | 'SIGNING_COMPLETED' 
  | 'ASSET_VERIFIED';

export interface FiduciaryAuditLogEntry {
  id: string;
  trustId: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  ipAddress: string;
  metadata: Record<string, any>;
  previousHash: string;
  currentHash: string;
  createdAt: string;
}

export interface ValidationError {
  code: string;
  severity: 'FATAL' | 'WARNING';
  message: string;
  pillar: 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW';
  suggestedFix?: string;
  autoFixAvailable?: boolean;
}

export interface ValidationIssue {
  id: string;
  pillar: 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW';
  level: 'FATAL' | 'WARNING' | 'COMPLIANT';
  ruleName: string;
  message: string;
  statutoryBasis: string;
  suggestedFix: string;
  autoFixAvailable?: boolean;
}

export interface KbaQuestion {
  id: string;
  question: string;
  options: string[];
  correctOptionIndex: number;
}

export type UFIPACategory = 
  | 'INCOME_DIVIDEND'
  | 'INCOME_INTEREST'
  | 'INCOME_RENT'
  | 'INCOME_ROYALTY_ORDINARY'
  | 'PRINCIPAL_CAPITAL_GAIN'
  | 'PRINCIPAL_STOCK_SPLIT'
  | 'PRINCIPAL_PROPERTY_SALE'
  | 'PRINCIPAL_RETURN_OF_CAPITAL'
  | 'EXPENSE_FIDUCIARY_FEE'
  | 'EXPENSE_COURT_COST'
  | 'EXPENSE_PROPERTY_TAX'
  | 'EXPENSE_CAPITAL_IMPROVEMENT'
  | 'DISTRIBUTION_BENEFICIARY_INCOME'
  | 'DISTRIBUTION_BENEFICIARY_PRINCIPAL';

export interface LedgerTransaction {
  id: string;
  date: string;
  description: string;
  category: UFIPACategory;
  grossAmount: number;
  principalPortion: number;
  incomePortion: number;
  courtSchedule: 'Schedule A' | 'Schedule B' | 'Schedule C' | 'Schedule D' | 'Schedule E' | 'Schedule F';
  payeeOrSource: string;
  notes?: string;
}
