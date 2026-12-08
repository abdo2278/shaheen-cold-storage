-- 062_import_enums.sql
-- The movement_source values the import and the opening count write (Phase 6).
--
-- They live in their own file for one reason: PostgreSQL will not let a new enum
-- value be *used* in the same transaction that adds it, and 070 does use them
-- (the partial unique index on movements is filtered by source = 'excel_import').
-- One file to add the labels, the next to use them.
--
-- Why the extra labels: 001 defined movement_source as
-- (app, excel_import, opening_count) while the deployed database got its version
-- from the older 030 definition, (app, excel, import, count). 030 is fixed now,
-- but the two databases still differ, so this adds every label to whichever one
-- is missing it. Nothing reads 'excel', 'import' or 'count'; they are kept so the
-- test database, the office database and a fresh install all have one schema.

ALTER TYPE movement_source ADD VALUE IF NOT EXISTS 'excel_import';
ALTER TYPE movement_source ADD VALUE IF NOT EXISTS 'opening_count';
ALTER TYPE movement_source ADD VALUE IF NOT EXISTS 'excel';
ALTER TYPE movement_source ADD VALUE IF NOT EXISTS 'import';
ALTER TYPE movement_source ADD VALUE IF NOT EXISTS 'count';

-- Same parity problem, same fix: 001 carries 'held' and the deployed database
-- took its list from 050, which does not.
ALTER TYPE submission_status ADD VALUE IF NOT EXISTS 'held';
