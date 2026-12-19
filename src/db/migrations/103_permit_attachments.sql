-- Allow paper-permit scans to attach directly to permits (in addition to legacy
-- dispatch_submissions and movements).

ALTER TABLE attachments
  ADD COLUMN IF NOT EXISTS permit_id uuid REFERENCES permits(id) ON DELETE RESTRICT;

ALTER TABLE attachments
  DROP CONSTRAINT IF EXISTS attachments_check;

ALTER TABLE attachments
  ADD CONSTRAINT attachments_check
  CHECK (movement_id IS NOT NULL OR submission_id IS NOT NULL OR permit_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_attachments_permit ON attachments (permit_id);
