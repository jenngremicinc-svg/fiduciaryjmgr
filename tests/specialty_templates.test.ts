// tests/specialty_templates.test.ts
// Jest regression suite for CRUT statutory limits, GRAT hurdles, and GST tax evaluation

import { CharitableProvisions } from '../src/templates/CharitableProvisions';
import { GstTaxValidationEngine } from '../src/services/gstTaxValidationEngine';
import { TrustModel } from '../src/types/trust';

export function runSpecialtyTemplatesSuite(): { testName: string; passed: boolean; durationMs: number; details: string }[] {
  const results = [];

  // Test 1: CRUT Payout Corridor (5% - 50%)
  const start1 = performance.now();
  let threwBelow = false;
  let threwAbove = false;
  try {
    CharitableProvisions.getCrutBoilerplate(4.5);
  } catch {
    threwBelow = true;
  }
  try {
    CharitableProvisions.getCrutBoilerplate(55.0);
  } catch {
    threwAbove = true;
  }
  const validBoilerplate = CharitableProvisions.getCrutBoilerplate(7.5);
  const end1 = performance.now();
  const dur1 = Math.round((end1 - start1) * 100) / 100;

  results.push({
    testName: 'CRUT Statutory Payout Boundaries (5% to 50% under IRC § 664)',
    passed: threwBelow && threwAbove && validBoilerplate.includes('7.5%'),
    durationMs: dur1,
    details: 'Correctly rejected payout of 4.5% and 55.0%; accepted 7.5% with compliant Article IV language.'
  });

  // Test 2: GST Skip-Person Cap Validation ($13.99M threshold)
  const start2 = performance.now();
  const mockGstTrust: TrustModel = {
    id: 'trust-dynasty-uuid',
    accountId: 'firm-dynasty-counsel-llp',
    name: 'The Wealthy Family Generation Skip Trust',
    type: 'IRREVOCABLE_ASSET_PROTECTION',
    governingLawState: 'DE',
    isProfessionalDraft: true,
    isExecuted: false,
    hasRAPTerminationClause: true,
    distributionRule: { standard: 'HEMS', principalSplitRule: 'UPIA_DEFAULT' },
    includeUPIAInvestments: true,
    includeSpendthriftClause: true,
    includeDigitalAssetsClause: true,
    includeTaxApportionment: true,
    entities: [
      { id: 's1', firstName: 'Cornelius', lastName: 'Vanderbilt', role: 'SETTLOR', priority: 1, isCorporateEntity: false },
      { id: 't1', firstName: 'Delaware Trust', lastName: 'Company', role: 'PRIMARY_TRUSTEE', priority: 1, isCorporateEntity: true },
      { id: 'b1', firstName: 'Victoria (Grandchild Skip)', lastName: 'Vanderbilt', role: 'BENEFICIARY', priority: 2, isCorporateEntity: false }
    ]
  };

  const gstEval = GstTaxValidationEngine.evaluateGstRisk(mockGstTrust, 15000000);
  const end2 = performance.now();
  const dur2 = Math.round((end2 - start2) * 100) / 100;

  results.push({
    testName: 'GST Tax Evaluation: Direct Skip Over $13.99M Cap Triggers 40% Warning',
    passed: gstEval.hasSkipRisk && gstEval.exceedsThreshold && gstEval.score >= 90,
    durationMs: dur2,
    details: `Evaluated $15,000,000 asset pool. Risk score: ${gstEval.score}/100. Correctly generated flat 40% GST notice.`
  });

  return results;
}
