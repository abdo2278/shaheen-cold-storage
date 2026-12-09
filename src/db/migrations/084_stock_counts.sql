-- 084_stock_counts.sql
-- الجرد الفعلي: a physical count of one chamber, and the settlements it produces.
--
-- A count is opened for a chamber and copies the book balance of every batch in
-- it onto a line. The counter types what he actually counted; the difference is
-- what the ledger is wrong by. Closing the count turns each non-zero difference
-- into an ordinary adjustment movement through the same movement path every other
-- screen uses, so the balance ends up at the counted number and the ledger keeps
-- its history instead of being rewritten.
--
-- Why the book quantity is stored on the line: it is the number the counter was
-- looking at. If the book moves while the count is open (a dispatch, a return),
-- the line is stale and closing refuses until it is refreshed, so a count never
-- silently undoes a movement that happened after the counting.
--
-- One draft per chamber at a time: two open counts of the same chamber would
-- settle the same balance twice.

CREATE TABLE stock_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'closed')),
  note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 500),
  opened_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  closed_at timestamptz,
  closed_note text CHECK (closed_note IS NULL OR length(btrim(closed_note)) BETWEEN 1 AND 500),
  CHECK (status = 'draft' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL))
);

CREATE UNIQUE INDEX uq_stock_counts_one_draft ON stock_counts (warehouse_id) WHERE status = 'draft';
CREATE INDEX idx_stock_counts_recent ON stock_counts (opened_at DESC);

CREATE TABLE stock_count_lines (
  count_id uuid NOT NULL REFERENCES stock_counts(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  -- What the book said when the count was opened, and when it was last refreshed.
  book_qty numeric(14,3) NOT NULL,
  -- NULL until somebody counts that line: an uncounted line is not a zero.
  counted_qty numeric(14,3),
  counted_at timestamptz,
  -- The settlement written when the count closed, so closing twice writes nothing twice.
  movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  PRIMARY KEY (count_id, batch_id),
  CHECK (counted_qty IS NULL OR counted_qty >= 0)
);
