-- DBF-INS-58 P0-A3: Row-Level Security for Multi-Tenant Isolation
-- Enforces fail-closed tenant boundary filtering at the database engine level.

ALTER TABLE ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_accounts FORCE ROW LEVEL SECURITY;

ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries FORCE ROW LEVEL SECURITY;

ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_lines FORCE ROW LEVEL SECURITY;

ALTER TABLE fiduciary_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiduciary_audit_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE retention_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE retention_registry FORCE ROW LEVEL SECURITY;

-- Tenant isolation policies: empty context returns NULL and evaluates to false, failing closed.
DROP POLICY IF EXISTS tenant_isolation_ledger_accounts ON ledger_accounts;
CREATE POLICY tenant_isolation_ledger_accounts ON ledger_accounts
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

DROP POLICY IF EXISTS tenant_isolation_ledger_entries ON ledger_entries;
CREATE POLICY tenant_isolation_ledger_entries ON ledger_entries
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

DROP POLICY IF EXISTS tenant_isolation_journal_lines ON journal_lines;
CREATE POLICY tenant_isolation_journal_lines ON journal_lines
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

DROP POLICY IF EXISTS tenant_isolation_audit_logs ON fiduciary_audit_logs;
CREATE POLICY tenant_isolation_audit_logs ON fiduciary_audit_logs
  USING (trust_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (trust_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

DROP POLICY IF EXISTS tenant_isolation_retention_registry ON retention_registry;
CREATE POLICY tenant_isolation_retention_registry ON retention_registry
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));
