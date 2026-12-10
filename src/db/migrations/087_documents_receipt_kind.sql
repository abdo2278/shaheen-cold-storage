-- 087_documents_receipt_kind.sql
-- The goods received note is a generated document like the delivery note, so the
-- documents table has to accept its kind. Dropped by name rather than by the
-- default name only, so a database where the constraint was named explicitly
-- still migrates.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents
  ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('daily', 'stock', 'expiry', 'dispatchNote', 'permit', 'inboundNote'));
