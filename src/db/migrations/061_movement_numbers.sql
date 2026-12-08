-- 061_movement_numbers.sql
-- A movement number a person can read out loud (Phase 5 review, 2026-12-08).
--
-- The dispatch note is handed to a receiver and can be shown to an inspector, so
-- the number on it has to be one a person can say over the phone and write down.
-- The row's uuid is the internal key and stays the internal key; this column is
-- what the paper carries.
--
-- Format M-YYYY-NNNNNN: M for movement, the year the row was received, and a
-- six-digit number from one sequence. One global sequence rather than a counter
-- per chamber per year, unlike a permit number (040): a permit number is
-- written by the ministry and scoped to its chamber, a movement number is ours
-- and has to be unique on its own, so a receiver quoting "M-2026-000417" is
-- unambiguous.
--
-- Two notes on how this is done:
--   * movements refuses UPDATE even for the owner (040, movements_append_only).
--     The backfill below is the one place that needs an UPDATE, so the trigger
--     is off for the length of this transaction and back on before it commits.
--     Every row is numbered in the order it was received, so an old printout
--     still matches its row.
--   * the DEFAULT is a sequence expression, so the number comes from the
--     database on every insert. Application code cannot forget it, and two
--     inserts cannot race to the same number.

CREATE SEQUENCE movement_no_seq;

ALTER TABLE movements ADD COLUMN movement_no text;

ALTER TABLE movements DISABLE TRIGGER movements_append_only;

WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY received_at, id) AS n
    FROM movements
)
UPDATE movements m
   SET movement_no = 'M-' || to_char(m.received_at, 'YYYY') || '-' || lpad(n.n::text, 6, '0')
  FROM numbered n
 WHERE n.id = m.id;

ALTER TABLE movements ENABLE TRIGGER movements_append_only;

-- Continue after the numbers already handed out (setval with is_called = false
-- makes the next nextval return exactly this value).
SELECT setval('movement_no_seq', coalesce((SELECT count(*) FROM movements), 0) + 1, false);

ALTER TABLE movements ALTER COLUMN movement_no SET NOT NULL;
ALTER TABLE movements ADD CONSTRAINT movements_movement_no_key UNIQUE (movement_no);
ALTER TABLE movements
  ALTER COLUMN movement_no
  SET DEFAULT ('M-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('movement_no_seq')::text, 6, '0'));

-- shaheen_app already has USAGE, SELECT on all sequences in public (grants.ts),
-- which covers movement_no_seq. Nothing else to grant.
