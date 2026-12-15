-- 097_documents_slow_stock_kind.sql
-- الأصناف الراكدة is generated and stored like the other reports, so the documents
-- table has to accept its kind. Dropped by name for the same reason 087 does.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents
  ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('daily', 'stock', 'expiry', 'movements', 'storekeeper', 'slow', 'dispatchNote', 'permit', 'inboundNote', 'countSheet'));
