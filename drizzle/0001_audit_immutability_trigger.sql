-- DBF-INS-58 P0-05: Append-Only Immutability Enforcement on fiduciary_audit_logs
-- Prevents UPDATE or DELETE operations on committed audit chain records at the database layer.

CREATE OR REPLACE FUNCTION prevent_fiduciary_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'fiduciary_audit_logs is append-only; % operations are prohibited.', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fiduciary_audit_logs_immutable ON fiduciary_audit_logs;

CREATE TRIGGER trg_fiduciary_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON fiduciary_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_fiduciary_audit_mutation();
