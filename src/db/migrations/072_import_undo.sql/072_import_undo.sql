-- What an import run created, so it can be undone exactly.
--
-- The owner is running the system on his real data as a trial and will clear it
-- afterwards. Clearing has to remove exactly what the run created and nothing
-- recorded by hand, so every row an import creates carries the run that made it.
-- The tags are the whole mechanism: without them an undo would have to guess from
-- timestamps, which is how a trial wipes a morning's real dispatches.

ALTER TABLE movements ADD COLUMN import_run_id uuid REFERENCES import_runs(id);
ALTER TABLE batches ADD COLUMN import_run_id uuid REFERENCES import_runs(id);
ALTER TABLE items ADD COLUMN import_run_id uuid REFERENCES import_runs(id);
ALTER TABLE permits ADD COLUMN import_run_id uuid REFERENCES import_runs(id);

CREATE INDEX ix_movements_import_run ON movements (import_run_id) WHERE import_run_id IS NOT NULL;
CREATE INDEX ix_batches_import_run ON batches (import_run_id) WHERE import_run_id IS NOT NULL;
CREATE INDEX ix_items_import_run ON items (import_run_id) WHERE import_run_id IS NOT NULL;
CREATE INDEX ix_permits_import_run ON permits (import_run_id) WHERE import_run_id IS NOT NULL;

-- A run can now end as undone, and the record of who undid it and when stays.
ALTER TABLE import_runs ADD COLUMN undone_at timestamptz;
ALTER TABLE import_runs ADD COLUMN undone_by uuid REFERENCES users(id);

ALTER TABLE import_runs DROP CONSTRAINT IF EXISTS import_runs_status_check;
ALTER TABLE import_runs
  ADD CONSTRAINT import_runs_status_check CHECK (status IN ('preview', 'committed', 'failed', 'undone'));
