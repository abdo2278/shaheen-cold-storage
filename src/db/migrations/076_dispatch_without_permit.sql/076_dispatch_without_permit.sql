-- A dispatch may exist with no permit on record.
--
-- The owner's words: he typed 0 into رقم الإذن on purpose, because those movements
-- are not recorded in the permits register. They are real dispatches and they
-- belong in the ledger. So the old rule ("an outflow must have a permit") was the
-- wrong way round: it turned his business into an error.
--
-- What replaces it is a record, not a refusal. Every movement carries which
-- reference it had (a permit number, a crossing permit only, or none), and every
-- dispatch with none is flagged and listed in the data quality report and wherever
-- a dispatch is shown. The gap stays visible; it just no longer blocks the truth.

ALTER TABLE movements DROP CONSTRAINT IF EXISTS movements_check;

ALTER TABLE movements
  ADD COLUMN permit_ref_kind text CHECK (permit_ref_kind IN ('number', 'pass', 'none'));

COMMENT ON COLUMN movements.permit_ref_kind IS
  'Which permit reference the row carried: a permit number, a crossing permit (اذن عبور) only, or none.';

CREATE INDEX ix_movements_no_permit ON movements (movement_date)
  WHERE permit_ref_kind = 'none';
