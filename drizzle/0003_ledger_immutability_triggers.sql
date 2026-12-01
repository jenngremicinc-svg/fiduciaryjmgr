-- DBF-INS-58 P0-A5-10: Database-Level Ledger & Journal Line Immutability Triggers
-- Protects journal_lines (preventing INSERT on posted or reversed ledger entries with explicit FOR UPDATE parent locking for race-free serialization) and posted/reversed ledger_entries from tampering or deletion.

CREATE OR REPLACE FUNCTION prevent_journal_line_mutation()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Explicitly lock parent ledger entry row FOR UPDATE to eliminate concurrent posting/reversal race conditions
    SELECT status INTO v_status
    FROM ledger_entries
    WHERE id = NEW.journal_id
    FOR UPDATE;

    IF v_status = 'posted' OR v_status = 'reversed' THEN
      RAISE EXCEPTION 'journal_lines cannot be added to a posted or reversed ledger entry.';
    END IF;

    RETURN NEW;
  ELSE
    RAISE EXCEPTION 'journal_lines are immutable; % operations are prohibited.', TG_OP;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_lines_immutable ON journal_lines;

CREATE TRIGGER trg_journal_lines_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON journal_lines
  FOR EACH ROW
  EXECUTE FUNCTION prevent_journal_line_mutation();

CREATE OR REPLACE FUNCTION enforce_ledger_entry_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ledger_entries cannot be deleted.';
  END IF;

  IF OLD.status = 'reversed' THEN
    RAISE EXCEPTION 'Reversed ledger entries are strictly immutable.';
  END IF;

  IF OLD.status = 'posted' THEN
    IF NOT (
      NEW.status = 'reversed'
      AND OLD.reversed_by_entry_id IS NULL
      AND NEW.reversed_by_entry_id IS NOT NULL
      AND NEW.reversal_reason IS NOT NULL
      AND char_length(btrim(NEW.reversal_reason)) >= 5
      AND NEW.id = OLD.id
      AND NEW.user_id = OLD.user_id
      AND NEW.tenant_id = OLD.tenant_id
      AND NEW.entry_number = OLD.entry_number
      AND NEW.description = OLD.description
      AND NEW.currency = OLD.currency
      AND NEW.actor_id = OLD.actor_id
      AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by
      AND NEW.posted_at IS NOT DISTINCT FROM OLD.posted_at
      AND NEW.reverses_entry_id IS NOT DISTINCT FROM OLD.reverses_entry_id
      AND NEW.idempotency_key = OLD.idempotency_key
      AND NEW.payload_hash = OLD.payload_hash
      AND NEW.entry_hash = OLD.entry_hash
      AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
      AND EXISTS (
        SELECT 1
        FROM ledger_entries rev
        WHERE rev.id = NEW.reversed_by_entry_id
          AND rev.tenant_id = OLD.tenant_id
          AND rev.reverses_entry_id = OLD.id
      )
    ) THEN
      RAISE EXCEPTION 'Posted ledger entries cannot be mutated except for single-step reversal linkage.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON ledger_entries;

CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION enforce_ledger_entry_immutability();
