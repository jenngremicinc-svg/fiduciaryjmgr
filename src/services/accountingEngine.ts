/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-05 Accounting Engine & Fixed-Point Transaction Validation Service
 */

import { LedgerTransaction, UFIPACategory } from '../types/trust';
import {
  validateJournalBalance,
  validateJournalBalanceExact,
  toMinorUnits,
  fromMinorUnits,
  toMinorUnitsExact,
  fromMinorUnitsExact,
  parseAuthoritativeMonetaryInput,
  DbJournalLine
} from '../db/schema';
import { JournalLine, JournalEntry } from '../types';

export {
  toMinorUnits,
  fromMinorUnits,
  toMinorUnitsExact,
  fromMinorUnitsExact,
  validateJournalBalanceExact,
  parseAuthoritativeMonetaryInput,
};

export interface LedgerValidationResult {
  isValid: boolean;
  totalDebit: number;
  totalCredit: number;
  totalDebitExact: string;
  totalCreditExact: string;
}

/**
 * Validates a journal entry using exact BigInt minor-unit arithmetic (no float tolerance drift),
 * ensuring debits exactly equal credits and rejecting empty, negative, or dual-sided lines.
 */
export function validateJournalEntry(entry: JournalEntry | any): boolean {
  if (!entry) {
    throw new Error('Validation Error: Journal entry object is undefined or null.');
  }

  const lines: Array<JournalLine | DbJournalLine | { debit: number | string; credit: number | string }> =
    entry.journal_lines || entry.lines;

  if (!lines || !Array.isArray(lines) || lines.length === 0) {
    throw new Error(
      `Validation Error [${entry.entryNumber || entry.id || 'unknown'}]: Journal entry contains no lines.`
    );
  }

  const result = validateJournalBalanceExact(
    lines.map(l => ({ debit: l.debit ?? '0', credit: l.credit ?? '0' }))
  );

  if (!result.isValid) {
    throw new Error(
      `Double-Entry Invariant Violation [${entry.entryNumber || entry.id || 'unknown'}]: ${result.error}`
    );
  }

  return true;
}

/**
 * Validates a ledger transaction using exact double-entry balance enforcement.
 * Throws an Error if the journal entry is unbalanced or invalid.
 */
export function validateAndPostLedgerTransaction(
  entryNumber: string,
  lines: Array<JournalLine | DbJournalLine | { debit: number | string; credit: number | string }>
): LedgerValidationResult {
  validateJournalEntry({ entryNumber, lines });

  const validation = validateJournalBalanceExact(
    lines.map(l => ({ debit: l.debit ?? '0', credit: l.credit ?? '0' }))
  );

  return {
    isValid: validation.isValid,
    totalDebit: Number(validation.totalDebitExact),
    totalCredit: Number(validation.totalCreditExact),
    totalDebitExact: validation.totalDebitExact,
    totalCreditExact: validation.totalCreditExact,
  };
}

export const DEFAULT_LEDGER_TRANSACTIONS: LedgerTransaction[] = [
  {
    id: 'tx_101',
    date: '2026-01-15',
    description: 'Quarterly Apple Inc. Dividend Distribution',
    category: 'INCOME_DIVIDEND',
    grossAmount: 4500.0,
    principalPortion: 0.0,
    incomePortion: 4500.0,
    courtSchedule: 'Schedule A',
    payeeOrSource: 'Apple Inc. via Brokerage Custody',
    notes: 'Verified against custodial Form 1099-DIV'
  },
  {
    id: 'tx_102',
    date: '2026-02-01',
    description: 'Commercial Real Estate Rental Income (Suite 400)',
    category: 'INCOME_RENT',
    grossAmount: 12000.0,
    principalPortion: 0.0,
    incomePortion: 12000.0,
    courtSchedule: 'Schedule A',
    payeeOrSource: 'Acme Logistics LLC',
    notes: 'Net of maintenance reserves withheld'
  },
  {
    id: 'tx_103',
    date: '2026-02-10',
    description: 'Trustee Annual Management Fee (Fiduciary Services)',
    category: 'EXPENSE_FIDUCIARY_FEE',
    grossAmount: 3500.0,
    principalPortion: 1750.0,
    incomePortion: 1750.0,
    courtSchedule: 'Schedule C',
    payeeOrSource: 'First National Trust & Custody',
    notes: 'Allocated 50/50 principal/income per trust instrument article VII'
  },
  {
    id: 'tx_104',
    date: '2026-03-01',
    description: 'Sale of Public Equity Securities (Vanguard S&P 500 Index)',
    category: 'PRINCIPAL_CAPITAL_GAIN',
    grossAmount: 75000.0,
    principalPortion: 75000.0,
    incomePortion: 0.0,
    courtSchedule: 'Schedule B',
    payeeOrSource: 'Vanguard Brokerage Services',
    notes: 'Proceeds credited to trust principal corpus'
  },
  {
    id: 'tx_105',
    date: '2026-03-15',
    description: 'Beneficiary Quarterly Income Distribution (Primary)',
    category: 'DISTRIBUTION_BENEFICIARY_INCOME',
    grossAmount: 10000.0,
    principalPortion: 0.0,
    incomePortion: 10000.0,
    courtSchedule: 'Schedule D',
    payeeOrSource: 'Eleanor Vance',
    notes: 'Disbursed via ACH wire transfer'
  }
];

/**
 * Exact penny-preserving UFIPA split using BigInt cent allocation
 * (odd cent remainder allocated deterministically to principal per statutory convention).
 */
export function calculateUFIPASplit(
  category: UFIPACategory,
  grossAmount: number | string
): {
  principalPortion: number;
  incomePortion: number;
  defaultSchedule: 'Schedule A' | 'Schedule B' | 'Schedule C' | 'Schedule D' | 'Schedule E' | 'Schedule F';
} {
  const grossMinor = parseAuthoritativeMonetaryInput(grossAmount);
  if (grossMinor < 0n) {
    throw new Error('UFIPA split grossAmount cannot be negative.');
  }

  switch (category) {
    case 'INCOME_DIVIDEND':
    case 'INCOME_INTEREST':
    case 'INCOME_RENT':
    case 'INCOME_ROYALTY_ORDINARY':
      return { principalPortion: 0, incomePortion: fromMinorUnits(grossMinor), defaultSchedule: 'Schedule A' };
    case 'PRINCIPAL_CAPITAL_GAIN':
    case 'PRINCIPAL_STOCK_SPLIT':
    case 'PRINCIPAL_PROPERTY_SALE':
    case 'PRINCIPAL_RETURN_OF_CAPITAL':
      return { principalPortion: fromMinorUnits(grossMinor), incomePortion: 0, defaultSchedule: 'Schedule B' };
    case 'EXPENSE_FIDUCIARY_FEE':
    case 'EXPENSE_COURT_COST':
    case 'EXPENSE_PROPERTY_TAX': {
      // Split at cent granularity (100 minor sub-units = 1 cent) so remainder stays deterministic
      const totalCents = (grossMinor + 50n) / 100n;
      const incomeCents = totalCents / 2n;
      const principalCents = totalCents - incomeCents;
      return {
        principalPortion: fromMinorUnits(principalCents * 100n),
        incomePortion: fromMinorUnits(incomeCents * 100n),
        defaultSchedule: 'Schedule C'
      };
    }
    case 'EXPENSE_CAPITAL_IMPROVEMENT':
      return { principalPortion: fromMinorUnits(grossMinor), incomePortion: 0, defaultSchedule: 'Schedule C' };
    case 'DISTRIBUTION_BENEFICIARY_INCOME':
      return { principalPortion: 0, incomePortion: fromMinorUnits(grossMinor), defaultSchedule: 'Schedule D' };
    case 'DISTRIBUTION_BENEFICIARY_PRINCIPAL':
      return { principalPortion: fromMinorUnits(grossMinor), incomePortion: 0, defaultSchedule: 'Schedule D' };
    default:
      return { principalPortion: 0, incomePortion: fromMinorUnits(grossMinor), defaultSchedule: 'Schedule A' };
  }
}

export function generateAccountingSummary(transactions: LedgerTransaction[]) {
  let totalIncomeMinor = 0n;
  let totalPrincipalMinor = 0n;
  let totalExpensesMinor = 0n;
  let totalDistributionsMinor = 0n;

  let totalPrincipalReceiptsMinor = 0n;
  let totalPrincipalDisbursementsMinor = 0n;
  let totalPrincipalDistributionsMinor = 0n;
  let totalIncomeReceiptsMinor = 0n;
  let totalIncomeDisbursementsMinor = 0n;
  let totalIncomeDistributionsMinor = 0n;

  const scheduleB: LedgerTransaction[] = [];
  const scheduleC: LedgerTransaction[] = [];
  const scheduleD: LedgerTransaction[] = [];
  const scheduleE: LedgerTransaction[] = [];
  const scheduleF: LedgerTransaction[] = [];

  const categoryTotalsMinor: Record<string, bigint> = {};

  for (const tx of transactions) {
    const grossMinor = parseAuthoritativeMonetaryInput(tx.grossAmount);
    const principalMinor = parseAuthoritativeMonetaryInput(tx.principalPortion);
    const incomeMinor = parseAuthoritativeMonetaryInput(tx.incomePortion);

    totalIncomeMinor += incomeMinor;
    totalPrincipalMinor += principalMinor;

    if (tx.courtSchedule === 'Schedule B') scheduleB.push(tx);
    if (tx.courtSchedule === 'Schedule C') scheduleC.push(tx);
    if (tx.courtSchedule === 'Schedule D') scheduleD.push(tx);
    if (tx.courtSchedule === 'Schedule E') scheduleE.push(tx);
    if (tx.courtSchedule === 'Schedule F') scheduleF.push(tx);

    if (tx.category.startsWith('PRINCIPAL_')) {
      if (tx.category.includes('GAIN') || tx.category.includes('SALE')) {
        totalPrincipalReceiptsMinor += grossMinor;
      } else {
        totalPrincipalDisbursementsMinor += grossMinor;
      }
    }
    if (tx.category.startsWith('INCOME_')) {
      totalIncomeReceiptsMinor += grossMinor;
    }
    if (tx.category.startsWith('EXPENSE_')) {
      totalExpensesMinor += grossMinor;
      if (principalMinor > 0n) totalPrincipalDisbursementsMinor += principalMinor;
      if (incomeMinor > 0n) totalIncomeDisbursementsMinor += incomeMinor;
    }
    if (tx.category.startsWith('DISTRIBUTION_')) {
      totalDistributionsMinor += grossMinor;
      if (tx.category.includes('PRINCIPAL')) {
        totalPrincipalDistributionsMinor += grossMinor;
      } else {
        totalIncomeDistributionsMinor += grossMinor;
      }
    }

    categoryTotalsMinor[tx.category] = (categoryTotalsMinor[tx.category] || 0n) + grossMinor;
  }

  const startingPrincipalMinor = toMinorUnitsExact('1500000.0000');
  const startingIncomeMinor = 0n;

  const endingPrincipalBalanceMinor =
    startingPrincipalMinor +
    totalPrincipalReceiptsMinor -
    totalPrincipalDisbursementsMinor -
    totalPrincipalDistributionsMinor +
    totalPrincipalMinor;
  const endingIncomeBalanceMinor =
    startingIncomeMinor +
    totalIncomeReceiptsMinor -
    totalIncomeDisbursementsMinor -
    totalIncomeDistributionsMinor;
  const totalFiduciaryCorpusMinor = endingPrincipalBalanceMinor + endingIncomeBalanceMinor;

  const categoryTotals: Record<string, number> = {};
  for (const [key, minorVal] of Object.entries(categoryTotalsMinor)) {
    categoryTotals[key] = fromMinorUnits(minorVal);
  }

  return {
    totalIncome: fromMinorUnits(totalIncomeMinor),
    totalPrincipal: fromMinorUnits(totalPrincipalMinor),
    totalExpenses: fromMinorUnits(totalExpensesMinor),
    totalDistributions: fromMinorUnits(totalDistributionsMinor),
    netIncome: fromMinorUnits(totalIncomeMinor - totalExpensesMinor),
    netPrincipal: fromMinorUnits(totalPrincipalMinor),
    startingPrincipal: fromMinorUnits(startingPrincipalMinor),
    startingIncome: fromMinorUnits(startingIncomeMinor),
    totalPrincipalReceipts: fromMinorUnits(totalPrincipalReceiptsMinor),
    totalPrincipalDisbursements: fromMinorUnits(totalPrincipalDisbursementsMinor),
    totalPrincipalDistributions: fromMinorUnits(totalPrincipalDistributionsMinor),
    totalIncomeReceipts: fromMinorUnits(totalIncomeReceiptsMinor),
    totalIncomeDisbursements: fromMinorUnits(totalIncomeDisbursementsMinor),
    totalIncomeDistributions: fromMinorUnits(totalIncomeDistributionsMinor),
    endingPrincipalBalance: fromMinorUnits(endingPrincipalBalanceMinor),
    endingIncomeBalance: fromMinorUnits(endingIncomeBalanceMinor),
    totalFiduciaryCorpus: fromMinorUnits(totalFiduciaryCorpusMinor),
    scheduleB,
    scheduleC,
    scheduleD,
    scheduleE,
    scheduleF,
    categoryTotals
  };
}
