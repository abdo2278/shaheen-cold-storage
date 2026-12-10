-- 088_backup_checks.sql
-- Whether a copy can be restored, not only whether it was written.
--
-- 085 gave the copies a register: a row per run, with its size and hash. A hash
-- proves the file did not change after it was written; it does not prove the
-- file opens. The only proof of that is restoring it, so this migration adds
-- two things:
--
--   backup_checks   a row per restore drill: which copy was restored, into which
--                   scratch database, how many tables and rows were compared,
--                   and which of them disagreed.
--
--   three columns on backups for the second location: the copy on the same disk
--                   as the database survives a bad query, not a dead disk, so
--                   the run also writes the file somewhere else and records
--                   where it went. disk_free_bytes is recorded at the start of
--                   the run so a shrinking disk is visible before it is full.
--
-- The row is written before the restore starts, for the same reason the backup
-- row is: a drill that dies leaves 'running' behind, which is the truth.
--
-- Every statement is IF NOT EXISTS: the runner tracks migrations by filename, so
-- a file that is renamed is a file it has not seen, and it runs it again. Being
-- idempotent means a renamed file is a no-op on a database that already applied
-- it under the old name, instead of a failed migration run and a service that
-- will not start.

ALTER TABLE backups
  ADD COLUMN IF NOT EXISTS disk_free_bytes bigint CHECK (disk_free_bytes IS NULL OR disk_free_bytes >= 0),
  ADD COLUMN IF NOT EXISTS copy_path text,
  ADD COLUMN IF NOT EXISTS copy_at timestamptz,
  ADD COLUMN IF NOT EXISTS copy_error text CHECK (copy_error IS NULL OR length(copy_error) <= 500),
  -- What the database held when the dump finished: table -> {rows, digest}. The
  -- drill compares the restored copy against this, so a restore that lost rows
  -- cannot hide behind "the shop kept working".
  ADD COLUMN IF NOT EXISTS manifest jsonb,
  ADD COLUMN IF NOT EXISTS manifest_at timestamptz;

CREATE TABLE IF NOT EXISTS backup_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Nullable on purpose: a drill can also be run against a file that was
  -- downloaded and copied back, and that file has no row in the register.
  backup_id uuid REFERENCES backups(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'passed', 'failed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  scratch_database text,
  tables_compared integer CHECK (tables_compared IS NULL OR tables_compared >= 0),
  rows_compared bigint CHECK (rows_compared IS NULL OR rows_compared >= 0),
  mismatched_tables text[] NOT NULL DEFAULT '{}',
  detail text CHECK (detail IS NULL OR length(detail) <= 1000),
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  CHECK (status = 'running' OR finished_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS backup_checks_started_idx ON backup_checks (started_at DESC);
CREATE INDEX IF NOT EXISTS backup_checks_status_idx ON backup_checks (status, started_at DESC);
