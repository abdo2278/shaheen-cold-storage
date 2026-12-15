-- 100_documents_section_kinds.sql
-- المطابقة and الأعمار are generated and stored like the other sheets, so the
-- documents table has to accept their kinds. Dropped by name for the same reason
-- 087 does.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents
  ADD CONSTRAINT documents_kind_check
  CHECK (kind IN ('daily', 'stock', 'expiry', 'movements', 'storekeeper', 'slow', 'ledger',
                  'stockSummary', 'reconciliation', 'aging',
                  'dispatchNote', 'permit', 'inboundNote', 'countSheet'));
