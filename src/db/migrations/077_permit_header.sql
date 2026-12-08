-- 077_permit_header.sql
-- The permit becomes a document, not a line.
--
-- The owner's own workbook settles it: of 598 permit numbers in سجل الحركات, 327
-- carry more than one line (median 2, max 62 lines, up to 20 distinct items), 248
-- of them span more than one chamber, and eleven carry lines dated on different
-- days. Until now a permit was one dispatch of one item: dispatch_submissions
-- holds batch_id and one quantity, so one item equals one permit, which is wrong
-- for 55 percent of his real movements.
--
-- The shape that follows from that: a permit header (number, date, direction,
-- destination, receiver, storekeeper, status) plus N lines. The ledger does not
-- change meaning. movements stays one row per line, and an approved line is still
-- exactly one movement, which is what keeps the chamber sheets and the daily
-- reconciliation tying with delta 0.
--
-- Uniqueness stays at the header level exactly as it is today: one permit number
-- per warehouse per year. A paper permit that covers two chambers is therefore
-- two permits here, and the backfill reports every number that does this.

CREATE TYPE permit_status AS ENUM ('draft', 'pending', 'approved', 'rejected', 'conflict');

ALTER TABLE permits
  -- The header the table never had. All nullable: the imported permits are filled
  -- by scripts/backfill-permit-headers.ts, and a draft permit on the phone may not
  -- have a destination yet.
  ADD COLUMN permit_date date,
  ADD COLUMN direction movement_type,
  ADD COLUMN destination_id uuid REFERENCES destinations(id) ON DELETE RESTRICT,
  ADD COLUMN receiver_name text,
  ADD COLUMN storekeeper_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN notes text,
  -- draft -> pending -> approved | rejected. conflict is a pending permit whose
  -- lines failed the stock check at approval time; it is still undecided.
  ADD COLUMN status permit_status NOT NULL DEFAULT 'draft',
  -- Idempotency for the phone: one client uuid per permit, not per line.
  ADD COLUMN client_uuid uuid UNIQUE,
  -- Bumped by every line added while the permit is open, so a stale copy on a
  -- second phone cannot overwrite the lines that arrived after it.
  ADD COLUMN version integer NOT NULL DEFAULT 1,
  -- Set by the backfill, so an imported permit is never mistaken for one the
  -- storekeepers entered through the app.
  ADD COLUMN header_backfilled_at timestamptz,
  ADD COLUMN decided_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN decision_reason text;

-- The lines of a permit that is still being built. A line becomes a movement only
-- when the permit is approved, so the ledger never sees an undecided line.
CREATE TABLE permit_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permit_id uuid NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  qty numeric(12, 3) NOT NULL CHECK (qty > 0),
  position integer NOT NULL CHECK (position > 0),
  -- Snapshotted when the line is added: the approver must see what the storekeeper
  -- saw, even if the batch's own dates were corrected afterwards.
  chamber_code text NOT NULL,
  item_code text NOT NULL,
  item_name_ar text NOT NULL,
  production_date date,
  expiry_date date,
  -- Set when the line fails the stock check, e.g. INSUFFICIENT_STOCK. The permit
  -- cannot be approved while any line carries a code.
  conflict_code text,
  movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (permit_id, position)
);

-- One approved line is one movement. The column is how a movement points back at
-- the line that produced it, so the ledger can be traced to the permit line.
ALTER TABLE movements
  ADD COLUMN permit_line_id uuid REFERENCES permit_lines(id) ON DELETE RESTRICT;

CREATE INDEX idx_permit_lines_permit ON permit_lines (permit_id, position);
CREATE INDEX idx_movements_permit_line ON movements (permit_line_id);
CREATE INDEX idx_permits_status ON permits (status, permit_date);
