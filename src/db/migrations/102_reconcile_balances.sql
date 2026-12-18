-- Balances that disagree with the ledger, put right once, with the old numbers kept.
--
-- Two code paths used to write a balance that was not the ledger's sum:
--
--   - the import and the opening count floored a balance at zero
--     (GREATEST(SUM(qty_delta), 0)), so a batch whose history came to -4 read as
--     0 and the shortage was hidden by the number that was supposed to show it;
--   - a batch with no movements at all got no balance row, so a zero-crate batch
--     read as a missing batch the next time somebody dispatched from it.
--
-- Both are fixed in the code. This puts the rows that already disagree back in
-- line, because a balance that is not its ledger is a wrong number on every
-- screen and in every report until it is corrected.
--
-- Nothing is deleted and no movement is written: this only recomputes the
-- denormalised quantity from the ledger, which is the definition of the column.
--
-- The repair is not one-way. Every row this touches is copied first, with the
-- number it held before and the number the ledger says, into
-- batch_balance_reconcile_backup: the owner can see exactly what moved, and any
-- single row can be put back by hand. A row that did not exist at all is recorded
-- with a NULL old quantity and the action 'inserted'.

CREATE TABLE IF NOT EXISTS batch_balance_reconcile_backup (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  /** The batch whose balance this is. Not a foreign key: the record outlives the row. */
  batch_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  warehouse_code text,
  /** What the balance held before this migration. NULL when there was no row. */
  old_qty numeric(14,3),
  /** What the ledger says, and what the balance holds after this migration. */
  new_qty numeric(14,3) NOT NULL,
  action text NOT NULL CHECK (action IN ('updated', 'inserted')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE batch_balance_reconcile_backup IS
  'Every balance migration 102 changed, with the number it held before and the ledger sum it was set to. Kept so a repair can be inspected and undone row by row.';

-- The balances that exist and disagree: the old number is the one being replaced.
INSERT INTO batch_balance_reconcile_backup (batch_id, warehouse_id, warehouse_code, old_qty, new_qty, action)
SELECT b.id,
       b.warehouse_id,
       w.code,
       bb.qty_on_hand,
       l.total,
       'updated'
  FROM batch_balances bb
  JOIN batches b ON b.id = bb.batch_id
  JOIN warehouses w ON w.id = b.warehouse_id
  JOIN (
    SELECT b2.id, COALESCE(SUM(m.qty_delta), 0)::numeric(14,3) AS total
      FROM batches b2
      LEFT JOIN movements m ON m.batch_id = b2.id
     GROUP BY b2.id
  ) AS l ON l.id = bb.batch_id
 WHERE bb.qty_on_hand <> l.total;

-- The batches with no balance row at all: the old number is NULL, because there
-- was none.
INSERT INTO batch_balance_reconcile_backup (batch_id, warehouse_id, warehouse_code, old_qty, new_qty, action)
SELECT b.id,
       b.warehouse_id,
       w.code,
       NULL,
       COALESCE(SUM(m.qty_delta), 0)::numeric(14,3),
       'inserted'
  FROM batches b
  JOIN warehouses w ON w.id = b.warehouse_id
  LEFT JOIN movements m ON m.batch_id = b.id
 WHERE NOT EXISTS (SELECT 1 FROM batch_balances bb WHERE bb.batch_id = b.id)
 GROUP BY b.id, b.warehouse_id, w.code;

INSERT INTO batch_balances (batch_id, qty_on_hand)
SELECT b.id, COALESCE(SUM(m.qty_delta), 0)::numeric(14,3)
  FROM batches b
  LEFT JOIN movements m ON m.batch_id = b.id
 GROUP BY b.id
HAVING NOT EXISTS (SELECT 1 FROM batch_balances bb WHERE bb.batch_id = b.id);

UPDATE batch_balances bb
   SET qty_on_hand = l.total,
       row_version = bb.row_version + 1,
       updated_at = now()
  FROM (
    SELECT b.id, COALESCE(SUM(m.qty_delta), 0)::numeric(14,3) AS total
      FROM batches b
      LEFT JOIN movements m ON m.batch_id = b.id
     GROUP BY b.id
  ) AS l
 WHERE bb.batch_id = l.id
   AND bb.qty_on_hand <> l.total;
