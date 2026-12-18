-- Balances that disagree with the ledger, put right once.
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
