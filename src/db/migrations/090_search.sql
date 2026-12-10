-- The search box (the top bar, every screen) matches on a normalised form of
-- each column: lower case, with the Arabic letter variants folded together
-- (أ إ آ ى ة) and tatweel dropped, so a name typed the way people type it finds
-- the row the way the workbook stores it. The query writes the same expression
-- the index is built on, which is what keeps a prefix search on an index rather
-- than a scan of the whole table.
--
-- text_pattern_ops is the operator class a prefix match (LIKE 'x%') needs: the
-- default collation would not use a plain btree for it.
CREATE INDEX IF NOT EXISTS items_name_search_idx
  ON items (translate(lower(name_ar), 'أإآىة', 'ااايه') text_pattern_ops);

CREATE INDEX IF NOT EXISTS items_code_search_idx
  ON items (lower(code) text_pattern_ops);

-- An item's English name is optional, and a search that types it should still
-- find the item.
CREATE INDEX IF NOT EXISTS items_name_en_search_idx
  ON items (translate(lower(coalesce(name_en, '')), 'أإآىة', 'ااايه') text_pattern_ops);

-- A permit is found by the number on the paper, which is typed digits only, but
-- the column is text and a leading zero has to behave.
CREATE INDEX IF NOT EXISTS permits_no_search_idx
  ON permits (lower(permit_no) text_pattern_ops);

-- A batch is found through its item and narrowed by its chamber, so the search
-- reads batches by the pair rather than by item alone.
CREATE INDEX IF NOT EXISTS batches_warehouse_item_idx
  ON batches (warehouse_id, item_id);

-- A batch typed as a date is found by its production date.
CREATE INDEX IF NOT EXISTS batches_production_idx
  ON batches (production_date);
