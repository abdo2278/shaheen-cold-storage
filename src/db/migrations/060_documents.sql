-- 060_documents.sql
-- Every PDF the system prints, recorded (plan section 4.11 and Phase 5).
--
-- A printed page has to be traceable: which template version made it, with what
-- parameters, and the exact bytes, so two copies can be compared years later.
-- The sha256 is over the normalised bytes (Chromium's clock and document id are
-- replaced with fixed values), which is what makes "generate it twice, get the
-- same document" a checkable claim rather than a hope.
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('daily', 'stock', 'expiry', 'dispatchNote', 'permit')),
  template_version text NOT NULL,
  params jsonb NOT NULL,
  sha256 bytea NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0),
  generated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  generated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX documents_kind_generated_at ON documents (kind, generated_at DESC);
