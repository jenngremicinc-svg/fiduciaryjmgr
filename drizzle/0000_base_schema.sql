-- DBF-INS-58 P0-A5-10: Authoritative Base Schema Migration (Aligned with src/db/schema.ts)
-- Safe for clean blank-database provisioning via ordered /drizzle/*.sql execution.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'AUDITOR_READONLY',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'AUDITOR_READONLY',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  granted_by TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_membership
  ON tenant_memberships(tenant_id, user_id);

CREATE TABLE IF NOT EXISTS role_audit_events (
  id SERIAL PRIMARY KEY,
  target_user_id INTEGER NOT NULL REFERENCES users(id),
  target_tenant_id TEXT NOT NULL,
  actor_user_id INTEGER NOT NULL REFERENCES users(id),
  previous_role TEXT,
  new_role TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL,
  account_number TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  is_control_account BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT NOW(),
  CONSTRAINT uk_ledger_tenant_account UNIQUE (tenant_id, account_number),
  CONSTRAINT uk_ledger_tenant_account_id UNIQUE (tenant_id, id),
  CONSTRAINT uk_ledger_tenant_account_currency UNIQUE (tenant_id, account_number, currency)
);

CREATE TABLE IF NOT EXISTS retention_registry (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  title TEXT NOT NULL,
  document_type TEXT NOT NULL,
  retention_domain TEXT NOT NULL,
  policy_code TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  scheduled_deletion_date TEXT,
  legal_hold_override BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_registry_doc
  ON retention_registry(tenant_id, document_id);

CREATE TABLE IF NOT EXISTS legal_holds (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL DEFAULT 'default_tenant',
  hold_code TEXT NOT NULL UNIQUE,
  matter_title TEXT NOT NULL,
  case_reference TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  custodian TEXT NOT NULL,
  issuing_authority TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  effective_at TEXT NOT NULL,
  review_date TEXT NOT NULL,
  released_at TEXT,
  release_authorization_ref TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_legal_hold
  ON legal_holds(tenant_id, hold_code);

CREATE TABLE IF NOT EXISTS accounting_periods (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL DEFAULT 'default_tenant',
  period_code TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'OPEN',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reopen_justification TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_period
  ON accounting_periods(tenant_id, period_code);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL,
  entry_number TEXT NOT NULL,
  description TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending_approval',
  actor_id TEXT NOT NULL,
  approved_by TEXT,
  posted_at TIMESTAMP,
  reversed_by_entry_id INTEGER,
  reverses_entry_id INTEGER,
  reversal_reason TEXT,
  idempotency_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  CONSTRAINT uk_ledger_tenant_entry_id UNIQUE (tenant_id, id),
  CONSTRAINT uk_ledger_tenant_entry_currency UNIQUE (tenant_id, id, currency),
  CONSTRAINT uk_ledger_tenant_reverses_entry UNIQUE (tenant_id, reverses_entry_id),
  CONSTRAINT fk_ledger_entries_tenant_reverses
    FOREIGN KEY (tenant_id, reverses_entry_id)
    REFERENCES ledger_entries(tenant_id, id)
    ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_ledger_tenant_idempotency
  ON ledger_entries(tenant_id, idempotency_key);

CREATE TABLE IF NOT EXISTS journal_lines (
  id SERIAL PRIMARY KEY,
  journal_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL,
  account_number TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  debit_minor BIGINT NOT NULL DEFAULT 0,
  credit_minor BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT chk_journal_lines_non_negative_exclusive CHECK (
    debit_minor >= 0 AND credit_minor >= 0 AND NOT (debit_minor > 0 AND credit_minor > 0)
  ),
  CONSTRAINT fk_journal_lines_tenant_entry
    FOREIGN KEY (tenant_id, journal_id)
    REFERENCES ledger_entries(tenant_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_journal_lines_tenant_account
    FOREIGN KEY (tenant_id, account_number)
    REFERENCES ledger_accounts(tenant_id, account_number)
    ON DELETE RESTRICT,
  CONSTRAINT fk_journal_lines_tenant_entry_currency
    FOREIGN KEY (tenant_id, journal_id, currency)
    REFERENCES ledger_entries(tenant_id, id, currency)
    ON DELETE RESTRICT,
  CONSTRAINT fk_journal_lines_tenant_account_currency
    FOREIGN KEY (tenant_id, account_number, currency)
    REFERENCES ledger_accounts(tenant_id, account_number, currency)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS fiduciary_audit_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  trust_id TEXT NOT NULL,
  sequence_number INTEGER NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  previous_hash TEXT NOT NULL,
  current_hash TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_audit_trust_seq
  ON fiduciary_audit_logs(trust_id, sequence_number);
