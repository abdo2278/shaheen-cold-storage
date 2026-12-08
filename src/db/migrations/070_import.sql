-- 070_import.sql
-- The Excel import and the opening count (plan section 11.3 listing 29, 11.6.1).
--
-- Nothing here touches the live ledger by itself. A preview writes only to the
-- stg_* tables, which exist so a rejected row can be shown with its sheet, its
-- row number and its reason without a single live row being created. Commit is
-- the only step that writes batches, permits and movements, and it does so one
-- chamber per transaction.
--
-- Four decisions the plan left to this phase:
--
--   1. The staging tables are permanent tables, not temporary ones: the review
--      step happens in the browser after the upload has finished, so the rows
--      have to outlive the request. They are cleared per run, and a run is
--      identified by a token the admin gets back from the preview.
--   2. import_runs keeps the file's SHA-256, not the file. The workbook is real
--      company data; it is not copied into the database or the repository, and
--      the hash is what makes a set of numbers traceable to the file that
--      produced them.
--   3. movements.excel_row_ref is unique where source = 'excel_import'. That is
--      the idempotency guarantee from listing 29: the same workbook row can be
--      imported once, and a second commit of the same sheet either finds it
--      already there or is refused, never duplicated.
--   4. The negative batches are not decided here. batch_resolutions records what
--      each one is (Excel figure, ledger figure, counted figure if there is one)
--      and what was done about it, and 'pending' is the default. Deciding is the
--      owner's, per section 11.6.

ALTER TABLE batches ADD COLUMN pallets integer CHECK (pallets IS NULL OR pallets >= 0);

CREATE TABLE import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token uuid NOT NULL UNIQUE,
  file_name text NOT NULL,
  file_sha256 text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0),
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'committed', 'failed')),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A preview is cheap to repeat, so it does not live long: after this the token
  -- is refused with 409 and the file has to be read again.
  expires_at timestamptz NOT NULL,
  committed_at timestamptz,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  reconciliation jsonb,
  notes text
);

-- Staging: one row per workbook row, kept exactly as read (raw jsonb) next to
-- the columns the cleaner looks at, so a rejection can always be explained.
CREATE TABLE stg_item (
  id bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  sheet text NOT NULL,
  row_no integer NOT NULL,
  raw jsonb NOT NULL,
  name_raw text,
  category_raw text,
  months_raw text,
  unit_raw text,
  parsed jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'valid', 'rejected', 'imported')),
  reject_reason text
);

CREATE TABLE stg_batch (
  id bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  sheet text NOT NULL,
  row_no integer NOT NULL,
  raw jsonb NOT NULL,
  warehouse_raw text,
  item_raw text,
  production_date_raw text,
  expiry_raw text,
  original_raw text,
  current_raw text,
  pallets_raw text,
  parsed jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'valid', 'rejected', 'imported')),
  reject_reason text
);

CREATE TABLE stg_movement (
  id bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  sheet text NOT NULL,
  row_no integer NOT NULL,
  raw jsonb NOT NULL,
  type_raw text,
  warehouse_raw text,
  item_raw text,
  production_date_raw text,
  qty_raw text,
  permit_no_raw text,
  permit_pass_raw text,
  destination_raw text,
  receiver_raw text,
  storekeeper_raw text,
  notes_raw text,
  parsed jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'valid', 'rejected', 'imported')),
  reject_reason text
);

-- Warnings and ambiguities that do not reject a row but must be shown: a date
-- that could be day-first or month-first, two columns that both look like a
-- permit number, a production date after the movement date.
CREATE TABLE stg_issue (
  id bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  sheet text NOT NULL,
  row_no integer,
  severity text NOT NULL CHECK (severity IN ('warning', 'blocking')),
  code text NOT NULL,
  message text NOT NULL,
  detail jsonb
);

CREATE INDEX idx_stg_movement_run ON stg_movement (run_id, status);
CREATE INDEX idx_stg_batch_run ON stg_batch (run_id, status);
CREATE INDEX idx_stg_item_run ON stg_item (run_id, status);
CREATE INDEX idx_stg_issue_run ON stg_issue (run_id);

-- The idempotency of listing 29, as an index rather than a habit.
CREATE UNIQUE INDEX ux_movements_excel_row ON movements (excel_row_ref) WHERE source = 'excel_import';

-- The opening count (11.6.1): one count per chamber, its lines, and the batch and
-- movement each line produced.
CREATE TABLE opening_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  count_date date NOT NULL,
  counted_by text NOT NULL CHECK (length(btrim(counted_by)) > 0),
  note text,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (warehouse_id, count_date)
);

CREATE TABLE opening_count_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id uuid NOT NULL REFERENCES opening_counts(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  production_date date NOT NULL,
  counted_cartons integer NOT NULL CHECK (counted_cartons >= 0),
  pallets integer CHECK (pallets IS NULL OR pallets >= 0),
  note text,
  batch_id uuid REFERENCES batches(id) ON DELETE RESTRICT,
  movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  UNIQUE (count_id, item_id, production_date)
);

-- One row per negative batch per import run: the Excel figure, the ledger figure,
-- what was counted, and what was decided. 'pending' means nobody has decided.
CREATE TABLE batch_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  excel_qty numeric(12, 2) NOT NULL,
  ledger_qty numeric(12, 2) NOT NULL,
  counted_qty integer,
  resolution text NOT NULL DEFAULT 'pending' CHECK (resolution IN ('pending', 'counted', 'adjusted')),
  reason text,
  movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  UNIQUE (run_id, batch_id)
);
