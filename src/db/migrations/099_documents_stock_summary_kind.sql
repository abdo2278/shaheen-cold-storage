-- 099_documents_stock_summary_kind.sql
-- الملخص is generated and stored like the reports, so the documents table has to
-- accept its kind. Dropped by name for the same reason 087 does.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents
  ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('daily', 'stock', 'expiry', 'movements', 'storekeeper', 'slow', 'ledger', 'stockSummary', 'dispatchNote', 'permit', 'inboundNote', 'countSheet'));
