-- 040_permits_and_ledger.sql
-- Permits and the movement ledger (plan section 5.5, listing 5).
--
-- The ledger is append-only. A correction is a new movement (an adjustment or a
-- reversal), never an edit, so the history of a batch can always be replayed.
-- shaheen_app is given SELECT and INSERT on movements and nothing else (see
-- src/db/grants.ts), and the trigger below refuses UPDATE and DELETE even for a
-- role that owns the table.
--
-- Two decisions the plan left to Phase 2, both commented where they are used:
--
--   1. qty stays positive, as the plan's schema says. The signed number the
--      balance moves by lives in qty_delta, so an adjustment of -5 cartons is
--      qty = 5, qty_delta = -5 and one CHECK keeps the two consistent. Without
--      it the plan's own integrity query ("WHEN 'adjustment' THEN m.qty, signed
--      at insert") cannot be true next to CHECK (qty > 0).
--   2. A movement can be reversed once. UNIQUE (reverses_movement_id) makes a
--      second reversal a database error as well as a 409 ALREADY_REVERSED.

CREATE TABLE permits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  permit_year smallint NOT NULL CHECK (permit_year BETWEEN 2000 AND 2100),
  permit_no text NOT NULL
    CHECK (permit_no = btrim(permit_no) AND length(permit_no) BETWEEN 1 AND 40),
  permit_pass_no text CHECK (permit_pass_no = btrim(permit_pass_no)),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Scoped per chamber per year (plan section 5.11): two chambers may both use
  -- number 1234 in 2026, the same chamber may not use it twice.
  UNIQUE (warehouse_id, permit_year, permit_no)
);

CREATE TABLE movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
  type movement_type NOT NULL,
  qty integer NOT NULL CHECK (qty > 0),          -- always positive; the magnitude
  qty_delta integer NOT NULL CHECK (qty_delta <> 0), -- signed; what the balance moves by
  movement_date date NOT NULL,                   -- when it happened
  permit_id uuid REFERENCES permits(id) ON DELETE RESTRICT,
  destination_id uuid REFERENCES destinations(id) ON DELETE RESTRICT,
  receiver_name text,
  storekeeper_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  reverses_movement_id uuid REFERENCES movements(id) ON DELETE RESTRICT,
  reason text,
  source movement_source NOT NULL DEFAULT 'app',
  excel_row_ref text,                            -- 'sheet!row' during migration
  submission_id uuid,                            -- Phase 3 adds the foreign key
  recorded_at_device timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  device_id text,

  CHECK (type <> 'outflow' OR permit_id IS NOT NULL),
  CHECK (type <> 'adjustment' OR (reason IS NOT NULL AND approved_by IS NOT NULL)),
  CHECK (type <> 'reversal' OR reverses_movement_id IS NOT NULL),
  CHECK (reverses_movement_id IS NULL OR reverses_movement_id <> id),
  -- One sign convention, enforced here so the integrity query in 5.8 is exact.
  CHECK (
    (type = 'inflow'    AND qty_delta = qty) OR
    (type = 'return'    AND qty_delta = qty) OR
    (type = 'outflow'   AND qty_delta = -qty) OR
    (type = 'adjustment' AND abs(qty_delta) = qty) OR
    (type = 'reversal')
  ),
  UNIQUE (reverses_movement_id)
);

CREATE TRIGGER movements_append_only
  BEFORE UPDATE OR DELETE ON movements
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Plan section 5.6.
CREATE INDEX idx_movements_batch_date ON movements (batch_id, movement_date DESC, id DESC);
CREATE INDEX idx_movements_date ON movements (movement_date DESC, id DESC);
CREATE INDEX idx_movements_permit ON movements (permit_id);
CREATE INDEX idx_movements_type_date ON movements (type, movement_date);
CREATE INDEX idx_movements_storekeeper ON movements (storekeeper_user_id, movement_date DESC);
