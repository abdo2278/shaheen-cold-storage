-- 095_documents_movements_kind.sql
-- تقرير الحركات is generated and stored like the other reports, so the documents
-- table has to accept its kind. Dropped by name for the same reason 087 does.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents
  ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('daily', 'stock', 'expiry', 'movements', 'dispatchNote', 'permit', 'inboundNote', 'countSheet'));
