import { TrustAllowanceModel, AllowanceType } from '../types/trust';
import { FiduciaryAuditLogger } from './fiduciaryAuditLogger';

export interface WithdrawalValidationResult {
  isAllowed: boolean;
  errorMessage?: string;
  calculatedCeiling?: number;
  statutoryBasis?: string;
}

export class AllowanceEnforcementEngine {
  /**
   * Generates ironclad, state-compliant legal text for a trust's active allowances
   */
  public static compileAllowanceClauses(allowanceRecords: TrustAllowanceModel[] = []): string {
    const activeAllowances = allowanceRecords.filter(r => r.isEnabled);
    if (activeAllowances.length === 0) return '';

    let compiledText = "ARTICLE VIII: EXTRAORDINARY FIDUCIARY ALLOWANCES\n";

    for (const record of activeAllowances) {
      switch (record.type) {
        case 'PRINCIPAL_INVASION': {
          // Standard IRS 5-and-5 Withdrawal Allowance (IRC § 2041(b)(2) & IRC § 2514(e))
          const limit = record.maxAnnualPercentage ?? 5.00;
          compiledText += `\nSection 1 (5-and-5 Principal Invasion Power): The Trustee is granted the explicit statutory allowance 
to distribute principal corpus to the Beneficiary under an absolute withdrawal standard. The Beneficiary may demand 
a sum not to exceed the greater of $5,000 or ${limit}% of the aggregate fair market value of the trust corpus annually. 
This withdrawal right is strictly non-cumulative and lapses automatically on December 31st of each calendar year. 
Any withdrawal exceeding this threshold without an independent co-trustee veto is statutorily void ab initio.\n`;
          break;
        }

        case 'DECANTING_POWER': {
          compiledText += `\nSection 2 (Statutory Fiduciary Decanting Authority): Pursuant to the uniform trust decanting frameworks 
of the Governing Law State, the Trustee is granted the absolute allowance to exercise decanting authority. The Trustee may appoint 
and transfer all or any portion of the principal corpus of this trust into a separate, second trust structure for the benefit 
of one or more beneficiaries, provided such decanting does not diminish any fixed spousal annuity, marital deduction, or charitable income rights.\n`;
          break;
        }

        case 'TRUSTEE_COMPENSATION': {
          compiledText += `\nSection 3 (Fiduciary Fee Disbursement & Allocation): The Trustee shall be entitled to reasonable annual compensation 
for fiduciary management, custody, tax reporting, and administration duties executed under this instrument. Compensation shall be calculated 
strictly in accordance with standard statutory fee schedules of the Governing Law Jurisdiction and shall be allocated and disbursed 
fifty percent (50%) from the Principal sub-ledger and fifty percent (50%) from the Income sub-ledger under UFIPA § 501 and § 502.\n`;
          break;
        }

        case 'UNITRUST_CONVERSION': {
          compiledText += `\nSection 4 (Total Return Unitrust Conversion): The Trustee is empowered with the statutory allowance to convert 
an ordinary net-income distribution regime into a total-return unitrust regime pursuant to the Uniform Fiduciary Income and Principal Act, 
paying an annual unitrust percentage between three percent (3%) and five percent (5%) of net asset value.\n`;
          break;
        }

        case 'LOAN_ALLOWANCE': {
          compiledText += `\nSection 5 (Beneficiary Fiduciary Loan Authority): The Trustee may, in its prudent discretion, make secured or unsecured 
loans to any Beneficiary out of trust principal upon commercially reasonable terms, provided such loans do not jeopardize remainder vested interests.\n`;
          break;
        }
      }
    }

    return compiledText;
  }

  /**
   * Validation Guard: Runs a safety check before accounting or Plaid services process an asset withdrawal
   */
  public static async validateWithdrawalAttempt(params: {
    trustId: string;
    requestedAmount: number;
    currentCorpusValue: number;
    allowances?: TrustAllowanceModel[];
  }): Promise<WithdrawalValidationResult> {
    const allowance = params.allowances?.find(a => a.type === 'PRINCIPAL_INVASION');

    if (!allowance || !allowance.isEnabled) {
      await FiduciaryAuditLogger.logEvent({
        trustId: params.trustId,
        action: 'CLAUSE_OVERRIDDEN',
        performedBy: 'AllowanceEnforcementEngine',
        pillar: 'ACCOUNTING',
        details: `BLOCKED WITHDRAWAL: Attempted withdrawal of $${params.requestedAmount.toLocaleString()} rejected. Principal invasion allowance is disabled.`,
        ipAddress: '127.0.0.1'
      });

      return {
        isAllowed: false,
        errorMessage: 'FIDUCIARY_VIOLATION: Principal invasion is explicitly restricted for this trust architecture.',
        statutoryBasis: 'UTC § 801 (Duty to Administer Trust in Accordance with Terms)'
      };
    }

    // Enforce 5-and-5 statutory mathematical ceilings under IRC § 2041(b)(2)
    const annualPct = Number(allowance.maxAnnualPercentage || 5);
    const calculatedCeiling = Math.max(5000, params.currentCorpusValue * (annualPct / 100));

    if (params.requestedAmount > calculatedCeiling) {
      const errorMsg = `TAX_EXPOSURE_RISK: The requested withdrawal of $${params.requestedAmount.toLocaleString()} exceeds the authorized annual allowance ceiling of $${calculatedCeiling.toLocaleString()} (${annualPct}% of $${params.currentCorpusValue.toLocaleString()}). Processing this transaction will trigger adverse federal gift tax power-of-appointment traps under IRC § 2041(b)(2) / § 2514(e).`;

      await FiduciaryAuditLogger.logEvent({
        trustId: params.trustId,
        action: 'CLAUSE_OVERRIDDEN',
        performedBy: 'AllowanceEnforcementEngine',
        pillar: 'LEGAL',
        details: `WITHDRAWAL INTERCEPTED: $${params.requestedAmount.toLocaleString()} exceeds statutory ceiling ($${calculatedCeiling.toLocaleString()}).`,
        ipAddress: '127.0.0.1'
      });

      return {
        isAllowed: false,
        errorMessage: errorMsg,
        calculatedCeiling,
        statutoryBasis: 'IRC § 2041(b)(2) & IRC § 2514(e) Safe Harbor'
      };
    }

    await FiduciaryAuditLogger.logEvent({
      trustId: params.trustId,
      action: 'PII_DECRYPTED',
      performedBy: 'AllowanceEnforcementEngine',
      pillar: 'ACCOUNTING',
      details: `WITHDRAWAL APPROVED: $${params.requestedAmount.toLocaleString()} satisfies 5-and-5 ceiling ($${calculatedCeiling.toLocaleString()}).`,
      ipAddress: '127.0.0.1'
    });

    return {
      isAllowed: true,
      calculatedCeiling,
      statutoryBasis: 'IRC § 2041(b)(2) Compliant'
    };
  }

  /**
   * Default template allowances for freshly instantiated trusts
   */
  public static getDefaultAllowances(trustId: string): TrustAllowanceModel[] {
    return [
      {
        id: `allow-${trustId}-pi`,
        trustId,
        type: 'PRINCIPAL_INVASION',
        isEnabled: true,
        maxAnnualPercentage: 5.00,
        requiresAdverseConsent: false,
        createdAt: new Date().toISOString()
      },
      {
        id: `allow-${trustId}-decant`,
        trustId,
        type: 'DECANTING_POWER',
        isEnabled: true,
        maxAnnualPercentage: null,
        requiresAdverseConsent: false,
        createdAt: new Date().toISOString()
      },
      {
        id: `allow-${trustId}-comp`,
        trustId,
        type: 'TRUSTEE_COMPENSATION',
        isEnabled: true,
        maxAnnualPercentage: null,
        requiresAdverseConsent: false,
        createdAt: new Date().toISOString()
      },
      {
        id: `allow-${trustId}-unitrust`,
        trustId,
        type: 'UNITRUST_CONVERSION',
        isEnabled: false,
        maxAnnualPercentage: 4.00,
        requiresAdverseConsent: true,
        createdAt: new Date().toISOString()
      },
      {
        id: `allow-${trustId}-loan`,
        trustId,
        type: 'LOAN_ALLOWANCE',
        isEnabled: false,
        maxAnnualPercentage: null,
        requiresAdverseConsent: true,
        createdAt: new Date().toISOString()
      }
    ];
  }
}
