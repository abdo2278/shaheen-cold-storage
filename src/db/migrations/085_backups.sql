-- 085_backups.sql
-- النسخ الاحتياطي: a record of every copy of the database that was taken.
--
-- The copy itself is a file on the machine's disk (var/backups). This table is
-- the register of those files: when a copy started, whether it finished, how big
-- it is and its hash, so the health page can say how old the newest good copy is
-- and the owner can see that last night's run happened.
--
-- Why the row is written before the dump starts: a run that crashes the process
-- leaves a 'running' row behind, which is the honest record of a copy that never
-- finished. A row written only at the end would make a failed night look like a
-- night that never happened.
--
-- Nothing here holds data from the database itself, only the shape of the run.

CREATE TABLE backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('manual', 'nightly')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  byte_size bigint CHECK (byte_size IS NULL OR byte_size >= 0),
  sha256 text CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  file_name text,
  error text CHECK (error IS NULL OR length(error) <= 500),
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  CHECK (status = 'running' OR finished_at IS NOT NULL)
);

CREATE INDEX backups_started_idx ON backups (started_at DESC);
CREATE INDEX backups_kind_status_idx ON backups (kind, status, started_at DESC);
