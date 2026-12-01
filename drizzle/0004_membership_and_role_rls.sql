-- DBF-INS-58 P0-A5-09: Extended Fail-Closed Row-Level Security for Membership, Role Audit,
-- Legal Holds, and Accounting Periods.

ALTER TABLE tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_tenant_memberships ON tenant_memberships;
CREATE POLICY tenant_isolation_tenant_memberships ON tenant_memberships
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

ALTER TABLE role_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_audit_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_role_audit_events ON role_audit_events;
CREATE POLICY tenant_isolation_role_audit_events ON role_audit_events
  USING (target_tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (target_tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

ALTER TABLE legal_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE legal_holds FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_legal_holds ON legal_holds;
CREATE POLICY tenant_isolation_legal_holds ON legal_holds
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));

ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_accounting_periods ON accounting_periods;
CREATE POLICY tenant_isolation_accounting_periods ON accounting_periods
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), ''));
