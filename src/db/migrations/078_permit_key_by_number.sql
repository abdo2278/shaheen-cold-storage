-- 078_permit_key_by_number.sql
-- The permit is the paper document: one number in one year, whatever chambers it
-- touches. 077 kept the old uniqueness (one number per chamber per year) and left
-- the decision open; the backfill settled it with a measurement.
--
-- Of 600 permit numbers in the imported ledger, 247 were used in more than one
-- chamber and one number spans nine. Keyed per chamber, those 600 documents were
-- stored as 1,417 permit rows, and no header could describe the document: the
-- fragment that holds a permit's seventh chamber had a different line count, a
-- different item list and sometimes a different date from the fragment that holds
-- its first.
--
-- So the chamber stops being a property of the permit and becomes a property of
-- the line, which is where it always lived in the workbook. permits keeps
-- warehouse_id as a legacy hint (the chamber of the first line) because the import
-- wrote it, but it is nullable now and nothing may filter reports by it: the
-- chamber of a movement is the chamber of its batch.

ALTER TABLE permits DROP CONSTRAINT permits_warehouse_id_permit_year_permit_no_key;
ALTER TABLE permits ALTER COLUMN warehouse_id DROP NOT NULL;

COMMENT ON COLUMN permits.warehouse_id IS
  'Legacy hint only: the chamber of the first line. A permit can span chambers; the chamber of a movement is its batch''s chamber.';

-- Merge the fragments into one permit per document. The surviving row is the
-- oldest one, so its id is the one any reference already holds.
--
-- Repointing a movement at the surviving permit is a change of reference, not a
-- change to the ledger: no quantity, no date, no balance moves. The append-only
-- trigger still refuses UPDATE even for the owner (040), so it is disabled for
-- exactly these two statements, the same way 061 renumbered movements.
ALTER TABLE movements DISABLE TRIGGER movements_append_only;
WITH canonical AS (
  SELECT DISTINCT ON (permit_year, permit_no) id, permit_year, permit_no
    FROM permits
   ORDER BY permit_year, permit_no, created_at, id
), mapping AS (
  SELECT p.id AS old_id, c.id AS new_id
    FROM permits p
    JOIN canonical c
      ON c.permit_year = p.permit_year
     AND c.permit_no = p.permit_no
)
UPDATE movements m
   SET permit_id = mapping.new_id
  FROM mapping
 WHERE m.permit_id = mapping.old_id
   AND mapping.old_id <> mapping.new_id;

WITH canonical AS (
  SELECT DISTINCT ON (permit_year, permit_no) id
    FROM permits
   ORDER BY permit_year, permit_no, created_at, id
)
DELETE FROM permits p
 WHERE p.id NOT IN (SELECT id FROM canonical);

ALTER TABLE movements ENABLE TRIGGER movements_append_only;

-- The headers that survived were computed from one chamber's lines. Clear them so
-- scripts/backfill-permit-headers.ts recomputes each one from every line the
-- document now has.
UPDATE permits
   SET header_backfilled_at = NULL,
       permit_date = NULL,
       direction = NULL,
       destination_id = NULL,
       receiver_name = NULL,
       storekeeper_user_id = NULL,
       status = 'draft';

-- Last, once the fragments are gone: the document's key.
ALTER TABLE permits ADD CONSTRAINT permits_year_permit_no_key UNIQUE (permit_year, permit_no);
