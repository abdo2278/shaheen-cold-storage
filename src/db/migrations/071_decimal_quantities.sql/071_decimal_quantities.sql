-- Quantities are decimal, not whole numbers.
--
-- The owner corrected the plan on 2026-12-08: in his business a carton is not
-- always whole. The workbook he sent carries 53.9, 0.5, 304.7 and 62.5, and he
-- says the fractions are normal and have to exist. Rounding them would invent
-- stock that is not there, so every column that holds a quantity becomes a
-- decimal with three places: a thousandth of a carton is far below anything the
-- warehouse can measure, and three places keep a decimal exact in the database.
--
-- Pallets stay whole: a pallet is a physical object you can count.
--
-- The CHECK constraints keep working unchanged: qty > 0, qty_delta <> 0 and
-- qty_on_hand >= 0 mean the same thing on a decimal.

ALTER TABLE batch_balances
  ALTER COLUMN qty_on_hand TYPE numeric(12, 3) USING qty_on_hand::numeric(12, 3);

ALTER TABLE movements
  ALTER COLUMN qty TYPE numeric(12, 3) USING qty::numeric(12, 3),
  ALTER COLUMN qty_delta TYPE numeric(12, 3) USING qty_delta::numeric(12, 3);

ALTER TABLE dispatch_submissions
  ALTER COLUMN qty_requested TYPE numeric(12, 3) USING qty_requested::numeric(12, 3),
  ALTER COLUMN snapshot_qty_at_record TYPE numeric(12, 3) USING snapshot_qty_at_record::numeric(12, 3);

ALTER TABLE opening_count_lines
  ALTER COLUMN counted_cartons TYPE numeric(12, 3) USING counted_cartons::numeric(12, 3);

ALTER TABLE batch_resolutions
  ALTER COLUMN excel_qty TYPE numeric(12, 3) USING excel_qty::numeric(12, 3),
  ALTER COLUMN ledger_qty TYPE numeric(12, 3) USING ledger_qty::numeric(12, 3),
  ALTER COLUMN counted_qty TYPE numeric(12, 3) USING counted_qty::numeric(12, 3);
