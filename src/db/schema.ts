/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-02 & FND-05 Core Financial Ledger Database Schema,
 * Drizzle ORM PostgreSQL Tables, & Fixed-Point Invariants
 */

import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  foreignKey,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Drizzle ORM PostgreSQL Schema (Managed by drizzle-kit in Cloud SQL)
// ---------------------------------------------------------------------------

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('AUDITOR_READONLY'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull(),
    role: text('role').notNull().default('AUDITOR_READONLY'),
    status: text('status').notNull().default('ACTIVE'),
    grantedBy: text('granted_by').notNull(),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  table => [
    uniqueIndex('uk_tenant_membership').on(table.tenantId, table.userId),
  ]
);

export const roleAuditEvents = pgTable('role_audit_events', {
  id: serial('id').primaryKey(),
  targetUserId: integer('target_user_id')
    .references(() => users.id)
    .notNull(),
  targetTenantId: text('target_tenant_id').notNull(),
  actorUserId: integer('actor_user_id')
    .references(() => users.id)
    .notNull(),
  previousRole: text('previous_role'),
  newRole: text('new_role').notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull(),
    accountNumber: text('account_number').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    currency: text('currency').notNull().default('USD'),
    isControlAccount: boolean('is_control_account').notNull().default(false),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  table => [
    unique('uk_ledger_tenant_account').on(table.tenantId, table.accountNumber),
    unique('uk_ledger_tenant_account_id').on(table.tenantId, table.id),
    unique('uk_ledger_tenant_account_currency').on(
      table.tenantId,
      table.accountNumber,
      table.currency
    ),
  ]
);

export const retentionRegistry = pgTable(
  'retention_registry',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull(),
    documentId: text('document_id').notNull(),
    title: text('title').notNull(),
    documentType: text('document_type').notNull(),
    retentionDomain: text('retention_domain').notNull(),
    policyCode: text('policy_code').notNull(),
    effectiveDate: text('effective_date').notNull(),
    scheduledDeletionDate: text('scheduled_deletion_date'),
    legalHoldOverride: boolean('legal_hold_override').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  table => [
    uniqueIndex('uk_tenant_registry_doc').on(table.tenantId, table.documentId),
  ]
);

export const legalHolds = pgTable(
  'legal_holds',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull().default('default_tenant'),
    holdCode: text('hold_code').notNull().unique(),
    matterTitle: text('matter_title').notNull(),
    caseReference: text('case_reference').notNull(),
    triggerType: text('trigger_type').notNull(),
    custodian: text('custodian').notNull(),
    issuingAuthority: text('issuing_authority').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    effectiveAt: text('effective_at').notNull(),
    reviewDate: text('review_date').notNull(),
    releasedAt: text('released_at'),
    releaseAuthorizationRef: text('release_authorization_ref'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  table => [
    uniqueIndex('uk_tenant_legal_hold').on(table.tenantId, table.holdCode),
  ]
);

export const accountingPeriods = pgTable(
  'accounting_periods',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull().default('default_tenant'),
    periodCode: text('period_code').notNull(),
    fiscalYear: integer('fiscal_year').notNull(),
    state: text('state').notNull().default('OPEN'),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    reopenJustification: text('reopen_justification'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  table => [
    uniqueIndex('uk_tenant_period').on(table.tenantId, table.periodCode),
  ]
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull(),
    entryNumber: text('entry_number').notNull(),
    description: text('description').notNull(),
    currency: text('currency').notNull().default('USD'),
    status: text('status').notNull().default('pending_approval'),
    actorId: text('actor_id').notNull(),
    approvedBy: text('approved_by'),
    postedAt: timestamp('posted_at'),
    reversedByEntryId: integer('reversed_by_entry_id'),
    reversesEntryId: integer('reverses_entry_id'),
    reversalReason: text('reversal_reason'),
    idempotencyKey: text('idempotency_key').notNull(),
    payloadHash: text('payload_hash').notNull(),
    entryHash: text('entry_hash').notNull(),
    createdAt: timestamp('created_at').defaultNow(),
  },
  table => [
    uniqueIndex('uk_ledger_tenant_idempotency').on(table.tenantId, table.idempotencyKey),
    unique('uk_ledger_tenant_entry_id').on(table.tenantId, table.id),
    unique('uk_ledger_tenant_entry_currency').on(table.tenantId, table.id, table.currency),
    unique('uk_ledger_tenant_reverses_entry').on(table.tenantId, table.reversesEntryId),
    foreignKey({
      columns: [table.tenantId, table.reversesEntryId],
      foreignColumns: [table.tenantId, table.id],
      name: 'fk_ledger_entries_tenant_reverses',
    }).onDelete('restrict'),
  ]
);

export const journalLines = pgTable(
  'journal_lines',
  {
    id: serial('id').primaryKey(),
    journalId: integer('journal_id').notNull(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    tenantId: text('tenant_id').notNull(),
    accountNumber: text('account_number').notNull(),
    currency: text('currency').notNull().default('USD'),
    debitMinor: bigint('debit_minor', { mode: 'bigint' }).notNull().default(0n),
    creditMinor: bigint('credit_minor', { mode: 'bigint' }).notNull().default(0n),
  },
  table => [
    foreignKey({
      columns: [table.tenantId, table.journalId],
      foreignColumns: [ledgerEntries.tenantId, ledgerEntries.id],
      name: 'fk_journal_lines_tenant_entry',
    }).onDelete('restrict'),
    foreignKey({
      columns: [table.tenantId, table.accountNumber],
      foreignColumns: [ledgerAccounts.tenantId, ledgerAccounts.accountNumber],
      name: 'fk_journal_lines_tenant_account',
    }).onDelete('restrict'),
    foreignKey({
      columns: [table.tenantId, table.journalId, table.currency],
      foreignColumns: [ledgerEntries.tenantId, ledgerEntries.id, ledgerEntries.currency],
      name: 'fk_journal_lines_tenant_entry_currency',
    }).onDelete('restrict'),
    foreignKey({
      columns: [table.tenantId, table.accountNumber, table.currency],
      foreignColumns: [
        ledgerAccounts.tenantId,
        ledgerAccounts.accountNumber,
        ledgerAccounts.currency,
      ],
      name: 'fk_journal_lines_tenant_account_currency',
    }).onDelete('restrict'),
  ]
);

export const fiduciaryAuditLogs = pgTable(
  'fiduciary_audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    trustId: text('trust_id').notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    actorId: text('actor_id').notNull(),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    ipAddress: text('ip_address').notNull(),
    metadataJson: text('metadata_json').notNull(),
    previousHash: text('previous_hash').notNull(),
    currentHash: text('current_hash').notNull(),
    createdAt: timestamp('created_at').defaultNow(),
  },
  table => [
    uniqueIndex('uk_audit_trust_seq').on(table.trustId, table.sequenceNumber),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  tenantMemberships: many(tenantMemberships),
  ledgerAccounts: many(ledgerAccounts),
  retentionRegistry: many(retentionRegistry),
  legalHolds: many(legalHolds),
  accountingPeriods: many(accountingPeriods),
  ledgerEntries: many(ledgerEntries),
  journalLines: many(journalLines),
  fiduciaryAuditLogs: many(fiduciaryAuditLogs),
}));

export const tenantMembershipsRelations = relations(tenantMemberships, ({ one }) => ({
  user: one(users, {
    fields: [tenantMemberships.userId],
    references: [users.id],
  }),
}));

export const ledgerAccountsRelations = relations(ledgerAccounts, ({ one }) => ({
  owner: one(users, {
    fields: [ledgerAccounts.userId],
    references: [users.id],
  }),
}));

export const retentionRegistryRelations = relations(retentionRegistry, ({ one }) => ({
  owner: one(users, {
    fields: [retentionRegistry.userId],
    references: [users.id],
  }),
}));

export const legalHoldsRelations = relations(legalHolds, ({ one }) => ({
  owner: one(users, {
    fields: [legalHolds.userId],
    references: [users.id],
  }),
}));

export const accountingPeriodsRelations = relations(accountingPeriods, ({ one }) => ({
  owner: one(users, {
    fields: [accountingPeriods.userId],
    references: [users.id],
  }),
}));

export const ledgerEntriesRelations = relations(ledgerEntries, ({ one, many }) => ({
  owner: one(users, {
    fields: [ledgerEntries.userId],
    references: [users.id],
  }),
  lines: many(journalLines),
}));

export const journalLinesRelations = relations(journalLines, ({ one }) => ({
  journal: one(ledgerEntries, {
    fields: [journalLines.journalId],
    references: [ledgerEntries.id],
  }),
  owner: one(users, {
    fields: [journalLines.userId],
    references: [users.id],
  }),
}));

export const fiduciaryAuditLogsRelations = relations(fiduciaryAuditLogs, ({ one }) => ({
  owner: one(users, {
    fields: [fiduciaryAuditLogs.userId],
    references: [users.id],
  }),
}));

// ---------------------------------------------------------------------------
// Fixed-Point Accounting Invariants & DDL Specifications
// ---------------------------------------------------------------------------

export const MINOR_UNIT_SCALE = 10000; // 4 decimal places (NUMERIC(18, 4))
export const MAX_SAFE_MONETARY_AMOUNT = 900_000_000_000; // $900B legacy JS-number compatibility boundary
export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'CHF', 'AUD'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export function assertSupportedCurrency(currency: string): SupportedCurrency {
  const normalized = (currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new Error(`Invalid ISO-4217 currency code: ${String(currency)}`);
  }
  if (!SUPPORTED_CURRENCIES.includes(normalized as SupportedCurrency)) {
    throw new Error(
      `Unsupported currency "${normalized}". Supported fiduciary currencies: ${SUPPORTED_CURRENCIES.join(', ')}.`
    );
  }
  return normalized as SupportedCurrency;
}

const MONETARY_SCALE_N = 4n;
const UNITS_PER_AMOUNT = 10n ** MONETARY_SCALE_N;
const MAX_SAFE_MINOR_UNITS_N = BigInt(MAX_SAFE_MONETARY_AMOUNT) * UNITS_PER_AMOUNT;
// Fits safely inside signed PostgreSQL BIGINT (max 9,223,372,036,854,775,807)
const MAX_ABSOLUTE_MINOR_UNITS = 9_000_000_000_000_000_000n;
const MAX_MONETARY_STRING_LENGTH = 64;

/**
 * Exact decimal-string parser (P0-A4-R1).
 * Rejects non-strings, whitespace, leading zeros, exponent notation, malformed decimals,
 * excess fractional scale (>4), and range overflow without floating-point rounding.
 */
export function toMinorUnitsExact(amount: string): bigint {
  if (typeof amount !== 'string') {
    throw new Error('Authoritative monetary input must be a decimal string.');
  }
  if (amount.length === 0 || amount.length > MAX_MONETARY_STRING_LENGTH) {
    throw new Error('Invalid decimal monetary format or length.');
  }
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(amount);
  if (!match) {
    throw new Error(`Invalid decimal monetary format: "${amount}".`);
  }
  const [, sign, whole, fractional = ''] = match;
  if (fractional.length > Number(MONETARY_SCALE_N)) {
    throw new Error(
      `Monetary amount "${amount}" exceeds 4-decimal-place precision policy.`
    );
  }
  const paddedFraction = fractional.padEnd(Number(MONETARY_SCALE_N), '0');
  const wholeUnits = BigInt(whole) * UNITS_PER_AMOUNT;
  const fractionalUnits = BigInt(paddedFraction || '0');
  const absoluteUnits = wholeUnits + fractionalUnits;
  if (absoluteUnits > MAX_ABSOLUTE_MINOR_UNITS) {
    throw new Error(`Monetary amount "${amount}" exceeds permitted range.`);
  }
  if (sign === '-' && absoluteUnits !== 0n) {
    return -absoluteUnits;
  }
  return absoluteUnits;
}

/**
 * Exact integer-unit to decimal-string serializer (scale 4).
 */
export function fromMinorUnitsExact(units: bigint): string {
  if (typeof units !== 'bigint') {
    throw new Error('Authoritative minor-unit serialization requires a bigint.');
  }
  const negative = units < 0n;
  const absolute = negative ? -units : units;
  const whole = absolute / UNITS_PER_AMOUNT;
  const fractional = (absolute % UNITS_PER_AMOUNT)
    .toString()
    .padStart(Number(MONETARY_SCALE_N), '0');
  return `${negative ? '-' : ''}${whole}.${fractional}`;
}

/**
 * Parses an authoritative monetary boundary value (decimal string preferred;
 * finite numbers are serialized via exact String() without .toFixed() rounding).
 */
export function parseAuthoritativeMonetaryInput(amount: string | number): bigint {
  if (typeof amount === 'string') {
    return toMinorUnitsExact(amount);
  }
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) {
      throw new Error(`Invalid monetary amount: ${String(amount)}`);
    }
    if (Math.abs(amount) > MAX_SAFE_MONETARY_AMOUNT) {
      throw new Error(
        `Monetary amount exceeds safe precision boundary: ${String(amount)}`
      );
    }
    const normalizedStr = Object.is(amount, -0) ? '0' : String(amount);
    return toMinorUnitsExact(normalizedStr);
  }
  throw new Error('Authoritative monetary input must be a decimal string or finite number.');
}

/**
 * Legacy compatibility helper for non-authoritative UI / analytics callers expecting `number`.
 */
export function toMinorUnits(amount: number | string): number {
  const minorBig = parseAuthoritativeMonetaryInput(amount);
  const abs = minorBig < 0n ? -minorBig : minorBig;
  if (abs > MAX_SAFE_MINOR_UNITS_N) {
    throw new Error(`Monetary amount exceeds safe precision boundary: ${String(amount)}`);
  }
  const numeric = Number(minorBig);
  if (!Number.isSafeInteger(numeric)) {
    throw new Error(`Monetary amount exceeds safe precision boundary: ${String(amount)}`);
  }
  return numeric;
}

export function fromMinorUnits(minorUnits: number | bigint): number {
  if (typeof minorUnits === 'bigint') {
    const abs = minorUnits < 0n ? -minorUnits : minorUnits;
    if (abs > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('Minor-unit bigint exceeds safe JS Number precision; use fromMinorUnitsExact.');
    }
    return Number(minorUnits) / MINOR_UNIT_SCALE;
  }
  return minorUnits / MINOR_UNIT_SCALE;
}

export interface DbLedgerAccount {
  id: string;
  tenantId: string;
  accountNumber: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  currency: string;
  isControlAccount: boolean;
  status: 'active' | 'frozen';
  createdAt: string;
}

export interface DbJournalEntry {
  id: string;
  tenantId: string;
  entryNumber: string;
  description: string;
  currency: string;
  status: 'posted' | 'pending_approval' | 'rejected' | 'reversed';
  postedAt: string;
  actorId: string;
  approvedBy?: string;
  reversedByEntryId?: string;
  reversalReason?: string;
  idempotencyKey: string;
  payloadHash?: string;
  hash: string;
}

export interface DbJournalLine {
  id: string;
  journalId: string;
  tenantId: string;
  accountId: string;
  debit: number;
  credit: number;
}

export interface DbDocumentRegistryEntry {
  id: string;
  tenantId: string;
  documentId: string;
  title: string;
  documentType: string;
  retentionDomain: string;
  policyCode: string;
  effectiveDate: string;
  scheduled_deletion_date: string | null;
  legalHoldOverride: boolean;
  createdAt: string;
}

/**
 * Validates the double-entry invariant for journal entries using exact BigInt minor units
 * (10^-4 precision matching PostgreSQL BIGINT / NUMERIC(18, 4)), avoiding IEEE-754 float drift.
 */
export function validateJournalBalanceExact(
  lines: Array<{ debit: string | number; credit: string | number }>
): {
  isValid: boolean;
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
  totalDebitExact: string;
  totalCreditExact: string;
  error?: string;
} {
  let totalDebitMinor = 0n;
  let totalCreditMinor = 0n;

  for (const line of lines) {
    const rawDebit = line.debit ?? '0';
    const rawCredit = line.credit ?? '0';

    const dMinor = parseAuthoritativeMonetaryInput(rawDebit);
    const cMinor = parseAuthoritativeMonetaryInput(rawCredit);

    if (dMinor < 0n || cMinor < 0n) {
      return {
        isValid: false,
        totalDebitMinor,
        totalCreditMinor,
        totalDebitExact: fromMinorUnitsExact(totalDebitMinor),
        totalCreditExact: fromMinorUnitsExact(totalCreditMinor),
        error: 'Negative debit or credit amounts are prohibited.',
      };
    }

    if (dMinor > 0n && cMinor > 0n) {
      return {
        isValid: false,
        totalDebitMinor,
        totalCreditMinor,
        totalDebitExact: fromMinorUnitsExact(totalDebitMinor),
        totalCreditExact: fromMinorUnitsExact(totalCreditMinor),
        error: 'A single journal line cannot have both debit and credit values.',
      };
    }

    totalDebitMinor += dMinor;
    totalCreditMinor += cMinor;
  }

  const totalDebitExact = fromMinorUnitsExact(totalDebitMinor);
  const totalCreditExact = fromMinorUnitsExact(totalCreditMinor);

  if (totalDebitMinor !== totalCreditMinor) {
    return {
      isValid: false,
      totalDebitMinor,
      totalCreditMinor,
      totalDebitExact,
      totalCreditExact,
      error: `Unbalanced journal: Total Debits ($${totalDebitExact}) must equal Total Credits ($${totalCreditExact}).`,
    };
  }

  if (totalDebitMinor === 0n && totalCreditMinor === 0n) {
    return {
      isValid: false,
      totalDebitMinor,
      totalCreditMinor,
      totalDebitExact,
      totalCreditExact,
      error: 'Journal entry must contain non-zero monetary amounts.',
    };
  }

  return {
    isValid: true,
    totalDebitMinor,
    totalCreditMinor,
    totalDebitExact,
    totalCreditExact,
  };
}

export function validateJournalBalance(
  lines: Array<{ debit: number | string; credit: number | string }>
): { isValid: boolean; totalDebit: number; totalCredit: number; error?: string } {
  try {
    const exact = validateJournalBalanceExact(lines);
    return {
      isValid: exact.isValid,
      totalDebit: Number(exact.totalDebitExact),
      totalCredit: Number(exact.totalCreditExact),
      error: exact.error,
    };
  } catch (err) {
    return {
      isValid: false,
      totalDebit: 0,
      totalCredit: 0,
      error: err instanceof Error ? err.message : 'Journal line contains invalid monetary values.',
    };
  }
}

/**
 * Rebuilt PostgreSQL DDL Schema definitions for DBF-INS-58 FND-02, FND-04 & FND-05 Compliance
 */
export const POSTGRESQL_LEDGER_DDL = `
-- FND-02: Tenant boundary, ledger, and append-only audit schemas
CREATE SCHEMA IF NOT EXISTS tenant;
CREATE SCHEMA IF NOT EXISTS ledger;
CREATE SCHEMA IF NOT EXISTS audit;

-- Ledger Accounts
CREATE TABLE IF NOT EXISTS ledger.ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    account_number VARCHAR(32) NOT NULL,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(32) NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
    currency VARCHAR(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
    is_control_account BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(32) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uk_tenant_account UNIQUE (tenant_id, account_number)
);

-- Journal Entries (Header)
CREATE TABLE IF NOT EXISTS ledger.journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    entry_number VARCHAR(64) NOT NULL,
    description TEXT NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
    status VARCHAR(32) NOT NULL DEFAULT 'pending_approval'
        CHECK (status IN ('pending_approval', 'posted', 'rejected', 'reversed')),
    posted_at TIMESTAMPTZ,
    actor_id UUID NOT NULL,
    approved_by UUID,
    idempotency_key VARCHAR(128) NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    hash CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uk_tenant_idempotency UNIQUE (tenant_id, idempotency_key)
);

-- Journal Lines (Double-entry items, immutable via ON DELETE RESTRICT)
CREATE TABLE IF NOT EXISTS ledger.journal_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id UUID NOT NULL REFERENCES ledger.journal_entries(id) ON DELETE RESTRICT,
    tenant_id UUID NOT NULL,
    account_id UUID NOT NULL REFERENCES ledger.ledger_accounts(id) ON DELETE RESTRICT,
    debit NUMERIC(18, 4) NOT NULL DEFAULT 0.0000 CHECK (debit >= 0),
    credit NUMERIC(18, 4) NOT NULL DEFAULT 0.0000 CHECK (credit >= 0),
    CONSTRAINT chk_exclusive_debit_credit CHECK (
        (debit = 0 AND credit > 0) OR (debit > 0 AND credit = 0)
    )
);

-- FND-04: Append-Only Fiduciary Audit Log Table
CREATE TABLE IF NOT EXISTS audit.fiduciary_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    sequence_number BIGINT NOT NULL,
    actor_id UUID NOT NULL,
    action VARCHAR(64) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    previous_hash CHAR(64) NOT NULL,
    current_hash CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uk_tenant_audit_seq UNIQUE (tenant_id, sequence_number)
);

-- Prevent mutation or deletion of posted ledger history and audit logs
CREATE OR REPLACE FUNCTION audit.prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Append-only ledger/audit record cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_immutable ON audit.fiduciary_audit_logs;
CREATE TRIGGER trg_audit_immutable
    BEFORE UPDATE OR DELETE ON audit.fiduciary_audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit.prevent_append_only_mutation();

-- Enable Row-Level Security & Explicit Tenant Isolation Policies
ALTER TABLE ledger.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger.journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit.fiduciary_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_ledger_accounts ON ledger.ledger_accounts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_journal_entries ON ledger.journal_entries
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_journal_lines ON ledger.journal_lines
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation_audit_logs ON audit.fiduciary_audit_logs
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- FND-15: Document Retention Registry with scheduled_deletion_date & legal hold override
CREATE SCHEMA IF NOT EXISTS retention;

CREATE TABLE IF NOT EXISTS retention.document_registry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    document_id VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL,
    document_type VARCHAR(48) NOT NULL,
    retention_domain VARCHAR(48) NOT NULL,
    policy_code VARCHAR(32) NOT NULL,
    effective_date DATE NOT NULL,
    scheduled_deletion_date DATE,
    legal_hold_override BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uk_tenant_registry_doc UNIQUE (tenant_id, document_id)
);

ALTER TABLE retention.document_registry ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_document_registry ON retention.document_registry
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
`;
