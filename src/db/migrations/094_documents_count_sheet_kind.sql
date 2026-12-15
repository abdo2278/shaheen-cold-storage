-- 094_documents_count_sheet_kind.sql
-- The blind count sheet is generated and stored like the reports, so the
-- documents table has to accept its kind. Dropped by name for the same reason
-- 087 does: a database where the constraint was named explicitly still migrates.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents
  ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('daily', 'stock', 'expiry', 'dispatchNote', 'permit', 'inboundNote', 'countSheet'));
