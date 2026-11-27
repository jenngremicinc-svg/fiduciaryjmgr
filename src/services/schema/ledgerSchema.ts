/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * DBF-INS-58 FND-05 & FND-10 Ledger Schema Definition
 * File: src/services/schema/ledgerSchema.ts
 */

export interface JournalEntryRecord {
  id: string;
  tenant_id: string;
  description: string;
  reference: string;
  timestamp: string;
}

export interface JournalLineRecord {
  id: string;
  tenant_id: string;
  journal_id: string;
  account_id: string;
  description?: string;
  debit_amount: number;
  credit_amount: number;
  timestamp: string;
}

/**
 * SQL DDL Schema for journal_entries and journal_lines supporting double-entry integrity.
 */
export const LEDGER_SCHEMA_SQL = `
-- Schema creation
CREATE SCHEMA IF NOT EXISTS ledger;

-- journal_entries table
CREATE TABLE IF NOT EXISTS ledger.journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    description TEXT NOT NULL,
    reference VARCHAR(128) NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uk_tenant_reference UNIQUE (tenant_id, reference)
);

-- journal_lines table with debit_amount, credit_amount, and account_id
CREATE TABLE IF NOT EXISTS ledger.journal_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    journal_id UUID NOT NULL REFERENCES ledger.journal_entries(id) ON DELETE CASCADE,
    account_id UUID NOT NULL,
    description TEXT,
    debit_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000 CHECK (debit_amount >= 0),
    credit_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000 CHECK (credit_amount >= 0),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_exclusive_debit_credit CHECK (
        (debit_amount = 0 AND credit_amount > 0) OR (debit_amount > 0 AND credit_amount = 0)
    )
);

-- Enable Row-Level Security
ALTER TABLE ledger.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger.journal_lines ENABLE ROW LEVEL SECURITY;
`;

/**
 * Validates double-entry balance for a set of journal lines containing debit_amount and credit_amount.
 */
export function validateLedgerSchemaBalance(lines: Array<{ debit_amount: number; credit_amount: number }>): {
  isValid: boolean;
  totalDebits: number;
  totalCredits: number;
  error?: string;
} {
  let totalDebits = 0;
  let totalCredits = 0;

  for (const line of lines) {
    const d = Number(line.debit_amount) || 0;
    const c = Number(line.credit_amount) || 0;

    if (d < 0 || c < 0) {
      return { isValid: false, totalDebits, totalCredits, error: 'Negative debit_amount or credit_amount is prohibited.' };
    }
    if (d > 0 && c > 0) {
      return { isValid: false, totalDebits, totalCredits, error: 'Exclusive debit/credit constraint violated: line cannot have both.' };
    }

    totalDebits += d;
    totalCredits += c;
  }

  totalDebits = Math.round(totalDebits * 10000) / 10000;
  totalCredits = Math.round(totalCredits * 10000) / 10000;

  const diff = Math.abs(totalDebits - totalCredits);
  if (diff > 0.0001) {
    return {
      isValid: false,
      totalDebits,
      totalCredits,
      error: `Double-Entry Invariant Violation: Total Debits ($${totalDebits.toFixed(2)}) must equal Total Credits ($${totalCredits.toFixed(2)}).`
    };
  }

  return { isValid: true, totalDebits, totalCredits };
}
