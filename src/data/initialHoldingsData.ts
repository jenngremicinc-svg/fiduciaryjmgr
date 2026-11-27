import { PortfolioHoldingModel } from '../types/trust';

export const INITIAL_PORTFOLIO_HOLDINGS: PortfolioHoldingModel[] = [
  {
    id: 'holding-aapl-01',
    trustId: 'trust-sterling-01',
    assetClass: 'BROKERAGE',
    tickerSymbol: 'AAPL',
    holdingName: 'Apple Inc. Common Stock',
    currentShares: 4000,
    lastKnownUnitPrice: 232.50,
    marketValue: 930000,
    pricingSource: 'ALPACA_API',
    updatedAt: new Date().toISOString(),
    taxLots: [
      {
        id: 'lot-aapl-01',
        holdingId: 'holding-aapl-01',
        acquisitionDate: '2022-03-15T10:00:00Z',
        sharesAcquired: 1500,
        costBasisPerShare: 165.20,
        totalCostBasis: 247800,
        status: 'OPEN',
        createdAt: '2022-03-15T10:00:00Z'
      },
      {
        id: 'lot-aapl-02',
        holdingId: 'holding-aapl-01',
        acquisitionDate: '2023-01-20T10:00:00Z',
        sharesAcquired: 1500,
        costBasisPerShare: 142.50,
        totalCostBasis: 213750,
        status: 'OPEN',
        createdAt: '2023-01-20T10:00:00Z'
      },
      {
        id: 'lot-aapl-03',
        holdingId: 'holding-aapl-01',
        acquisitionDate: '2024-07-10T10:00:00Z',
        sharesAcquired: 1000,
        costBasisPerShare: 228.00,
        totalCostBasis: 228000,
        status: 'OPEN',
        createdAt: '2024-07-10T10:00:00Z'
      }
    ]
  },
  {
    id: 'holding-vt-02',
    trustId: 'trust-sterling-01',
    assetClass: 'BROKERAGE',
    tickerSymbol: 'VT',
    holdingName: 'Vanguard Total World Stock ETF',
    currentShares: 12500,
    lastKnownUnitPrice: 118.40,
    marketValue: 1480000,
    pricingSource: 'ALPACA_API',
    updatedAt: new Date().toISOString(),
    taxLots: [
      {
        id: 'lot-vt-01',
        holdingId: 'holding-vt-02',
        acquisitionDate: '2021-06-12T10:00:00Z',
        sharesAcquired: 12500,
        costBasisPerShare: 98.10,
        totalCostBasis: 1226250,
        status: 'OPEN',
        createdAt: '2021-06-12T10:00:00Z'
      }
    ]
  },
  {
    id: 'holding-bnd-03',
    trustId: 'trust-sterling-01',
    assetClass: 'BROKERAGE',
    tickerSymbol: 'BND',
    holdingName: 'Vanguard Total Bond Market ETF',
    currentShares: 9000,
    lastKnownUnitPrice: 74.20,
    marketValue: 667800,
    pricingSource: 'ALPACA_API',
    updatedAt: new Date().toISOString(),
    taxLots: [
      {
        id: 'lot-bnd-01',
        holdingId: 'holding-bnd-03',
        acquisitionDate: '2023-10-05T10:00:00Z',
        sharesAcquired: 9000,
        costBasisPerShare: 72.80,
        totalCostBasis: 655200,
        status: 'OPEN',
        createdAt: '2023-10-05T10:00:00Z'
      }
    ]
  },
  {
    id: 'holding-gold-04',
    trustId: 'trust-sterling-01',
    assetClass: 'PRECIOUS_METALS',
    holdingName: 'Physical Allocated Gold Bullion (99.99% Fine)',
    currentShares: 150,
    lastKnownUnitPrice: 2680.00,
    marketValue: 402000,
    pricingSource: 'MANUAL_APPRAISAL',
    updatedAt: new Date().toISOString(),
    taxLots: [
      {
        id: 'lot-gold-01',
        holdingId: 'holding-gold-04',
        acquisitionDate: '2022-08-14T10:00:00Z',
        sharesAcquired: 150,
        costBasisPerShare: 1820.00,
        totalCostBasis: 273000,
        status: 'OPEN',
        createdAt: '2022-08-14T10:00:00Z'
      }
    ],
    metalsDetails: {
      metalType: 'Gold Bullion Bars (London Good Delivery)',
      weightTroyOunces: 150.0000,
      vaultLocationId: 'Brink’s Secure Custody Vault #DE-8841 (Wilmington, DE)',
      allocatedSerialNumbers: [
        'BAR-AU-2022-99120-VALCAMBI',
        'BAR-AU-2022-99121-VALCAMBI',
        'BAR-AU-2022-99122-VALCAMBI'
      ]
    }
  },
  {
    id: 'holding-patent-05',
    trustId: 'trust-sterling-01',
    assetClass: 'INTELLECTUAL_PROPERTY',
    holdingName: 'CRISPR-Cas9 Therapeutic Delivery System Patent',
    currentShares: 1,
    lastKnownUnitPrice: 750000.00,
    marketValue: 750000,
    pricingSource: 'MANUAL_APPRAISAL',
    updatedAt: new Date().toISOString(),
    taxLots: [
      {
        id: 'lot-patent-01',
        holdingId: 'holding-patent-05',
        acquisitionDate: '2020-04-18T10:00:00Z',
        sharesAcquired: 1,
        costBasisPerShare: 250000.00,
        totalCostBasis: 250000,
        status: 'OPEN',
        createdAt: '2020-04-18T10:00:00Z'
      }
    ],
    ipDetails: {
      subclass: 'IP_PATENT',
      patentRegistrationNumber: 'US-PAT-11,482,910-B2',
      jurisdiction: 'US (USPTO) & PCT International',
      expirationDate: '2038-11-20',
      lastAppraisalDate: '2025-02-10',
      accruedRoyaltiesReceivable: 85000.00
    }
  },
  {
    id: 'holding-note-06',
    trustId: 'trust-sterling-01',
    assetClass: 'PROMISSORY_NOTE',
    holdingName: 'Pacific Ridge Senior Secured Mezzanine Promissory Note',
    currentShares: 1,
    lastKnownUnitPrice: 442180.00,
    marketValue: 442180,
    pricingSource: 'MANUAL_APPRAISAL',
    updatedAt: new Date().toISOString(),
    taxLots: [
      {
        id: 'lot-note-01',
        holdingId: 'holding-note-06',
        acquisitionDate: '2023-06-30T10:00:00Z',
        sharesAcquired: 1,
        costBasisPerShare: 500000.00,
        totalCostBasis: 500000,
        status: 'OPEN',
        createdAt: '2023-06-30T10:00:00Z'
      }
    ],
    notesDetails: {
      borrowerName: 'Pacific Ridge Commercial Properties, LLC',
      principalAmount: 500000.00,
      annualInterestRate: 8.50,
      maturityDate: '2029-06-30',
      amortizationType: 'AMORTIZING',
      paymentFrequency: 'MONTHLY',
      nextPaymentDueDate: '2026-12-01',
      outstandingBalance: 442180.00
    }
  }
];
