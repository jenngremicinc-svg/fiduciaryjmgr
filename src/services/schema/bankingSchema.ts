/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * DBF-INS-58 FND-10 Banking and Cash Management Schema Definitions
 * File: src/services/schema/bankingSchema.ts
 */

export interface CashAccountRecord {
  cash_account_id: string;
  tenant_id: string;
  institution_id: string;
  account_owner_reference: string;
  account_type: 'checking' | 'savings' | 'custody' | 'settlement';
  currency: string;
  account_mask: string;
  ledger_account_id: string;
  external_account_id: string;
  account_status: 'active' | 'frozen' | 'closed';
  verification_status: 'verified' | 'pending' | 'failed';
  reconciliation_status: 'reconciled' | 'unreconciled' | 'discrepancy';
  created_at: string;
}

export interface PaymentInstructionRecord {
  payment_instruction_id: string;
  tenant_id: string;
  cash_account_id: string;
  beneficiary_id: string;
  amount: number;
  currency: string;
  payment_rail: 'ACH' | 'Wire' | 'RTP' | 'FedNow' | 'SWIFT' | 'Internal';
  state: 'DRAFT' | 'SUBMITTED' | 'VALIDATING' | 'APPROVAL_PENDING' | 'AUTHORIZED' | 'QUEUED' | 'SENT' | 'PROCESSING' | 'SETTLED' | 'FAILED' | 'HELD';
  idempotency_key: string;
  created_at: string;
}

export interface BankStatementLineRecord {
  statement_line_id: string;
  tenant_id: string;
  cash_account_id: string;
  statement_date: string;
  description: string;
  amount: number;
  type: 'debit' | 'credit';
  reconciliation_outcome: 'MATCHED' | 'UNMATCHED_INTERNAL' | 'AMOUNT_MISMATCH' | 'TIMING_DIFFERENCE' | 'PENDING';
  matched_journal_id?: string;
  created_at: string;
}

/**
 * SQL DDL Schema for cash_accounts, payment_instructions, and bank_statement_lines (FND-10).
 */
export const BANKING_SCHEMA_SQL = `
-- Schemas
CREATE SCHEMA IF NOT EXISTS banking;
CREATE SCHEMA IF NOT EXISTS reconciliation;

-- cash_accounts table
CREATE TABLE IF NOT EXISTS banking.cash_accounts (
    cash_account_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    institution_id VARCHAR(64) NOT NULL,
    account_owner_reference VARCHAR(255) NOT NULL,
    account_type VARCHAR(32) NOT NULL CHECK (account_type IN ('checking', 'savings', 'custody', 'settlement')),
    currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    account_mask VARCHAR(16) NOT NULL,
    ledger_account_id UUID NOT NULL,
    external_account_id VARCHAR(128) NOT NULL,
    account_status VARCHAR(32) NOT NULL DEFAULT 'active',
    verification_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    reconciliation_status VARCHAR(32) NOT NULL DEFAULT 'unreconciled',
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- payment_instructions table (FND-10 Payment Lifecycle)
CREATE TABLE IF NOT EXISTS banking.payment_instructions (
    payment_instruction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    cash_account_id UUID NOT NULL REFERENCES banking.cash_accounts(cash_account_id),
    beneficiary_id VARCHAR(128) NOT NULL,
    amount NUMERIC(18, 4) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    payment_rail VARCHAR(32) NOT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    idempotency_key VARCHAR(128) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uk_tenant_payment_idem UNIQUE (tenant_id, idempotency_key)
);

-- bank_statement_lines table for reconciliation
CREATE TABLE IF NOT EXISTS reconciliation.bank_statement_lines (
    statement_line_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    cash_account_id UUID NOT NULL REFERENCES banking.cash_accounts(cash_account_id),
    statement_date DATE NOT NULL,
    description TEXT NOT NULL,
    amount NUMERIC(18, 4) NOT NULL CHECK (amount > 0),
    type VARCHAR(16) NOT NULL CHECK (type IN ('debit', 'credit')),
    reconciliation_outcome VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    matched_journal_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- Enable RLS
ALTER TABLE banking.cash_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE banking.payment_instructions ENABLE ROW LEVEL SECURITY;
ALTER TABLE reconciliation.bank_statement_lines ENABLE ROW LEVEL SECURITY;
`;
