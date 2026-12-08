-- 050_workflow.sql
-- Dispatch submissions, attachments, idempotency keys and PDF jobs (plan
-- section 5.5, listings 6 and 7).
--
-- The submission is what the phone writes when it has no connection. It is the
-- queue, the audit trail of what was recorded offline, and the thing the admin
-- approves. Stock only moves on approval (or immediately, when the approval
-- rule in settings says the quantity is small enough), so a submission is never
-- a reservation.
--
-- client_uuid is generated on the phone and is UNIQUE: a retry of the same
-- queued submission cannot create a second one, whatever the network did.

-- Same fix as 030: submission_status comes from 001, and 'cancelled' is the one
-- value it does not carry.
ALTER TYPE submission_status ADD VALUE IF NOT EXISTS 'cancelled';

CREATE TABLE dispatch_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_uuid uuid NOT NULL UNIQUE,
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  qty_requested integer NOT NULL CHECK (qty_requested > 0),
  permit_no text NOT NULL CHECK (permit_no = btrim(permit_no) AND length(permit_no) BETWEEN 1 AND 40),
  permit_pass_no text,
  destination_id uuid REFERENCES destinations(id) ON DELETE RESTRICT,
  receiver_name text,
  notes text,
  storekeeper_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  device_id text NOT NULL,
  recorded_at_device timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  snapshot_qty_at_record integer,           -- what the phone showed
  status submission_status NOT NULL DEFAULT 'pending',
  conflict_detail jsonb,
  movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  decision_reason text,
  CHECK (received_at > recorded_at_device - interval '1 day')  -- clock-skew tolerance
);

-- Phase 2 left movements.submission_id as a bare uuid because this table did
-- not exist yet. The foreign key is added now that it does.
ALTER TABLE movements
  ADD CONSTRAINT movements_submission_fk
  FOREIGN KEY (submission_id) REFERENCES dispatch_submissions(id) ON DELETE RESTRICT;

CREATE TABLE attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  submission_id uuid REFERENCES dispatch_submissions(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('permit_scan', 'note')),
  relative_path text NOT NULL,
  mime_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0),
  sha256 bytea NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  immutable boolean NOT NULL DEFAULT false,
  CHECK (movement_id IS NOT NULL OR submission_id IS NOT NULL)
);

CREATE TABLE idempotency_keys (
  key text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  endpoint text NOT NULL,
  request_hash bytea NOT NULL,
  status text NOT NULL CHECK (status IN ('in_progress', 'done')),
  response_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  PRIMARY KEY (key, user_id, endpoint)
);

CREATE TABLE pdf_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  ref_table text NOT NULL,
  ref_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts smallint NOT NULL DEFAULT 0,
  relative_path text,
  sha256 bytea,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  requested_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  error text
);

-- Plan section 5.6: the queues are read newest-first and by status.
CREATE INDEX idx_submissions_status ON dispatch_submissions (status, received_at DESC);
CREATE INDEX idx_submissions_storekeeper ON dispatch_submissions (storekeeper_user_id, received_at DESC);
CREATE INDEX idx_submissions_batch ON dispatch_submissions (batch_id);
CREATE INDEX idx_attachments_submission ON attachments (submission_id);
CREATE INDEX idx_attachments_movement ON attachments (movement_id);
CREATE INDEX idx_pdf_jobs_status ON pdf_jobs (status, requested_at);
