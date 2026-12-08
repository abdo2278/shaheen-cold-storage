-- 030_batches.sql
-- Batches and their balances (plan section 5.5, listing 5).
--
-- A batch is one item, in one chamber, made on one day: that triple is unique,
-- so the same production date cannot be entered twice (409 BATCH_EXISTS).
--
-- batch_balances holds one row per batch and is the only row two writers can
-- fight over. Every stock change locks this row, never the batch row (plan
-- section 5.7): it is the narrowest lock that is still correct.
--
-- qty_on_hand >= 0 is the constraint that makes a negative balance impossible
-- even if a future bug in the service forgets to check (plan section 5.5: "the
-- 7% fix"). The service checks first so the phone gets a clean 409 instead of a
-- raw constraint error; the CHECK is the backstop.

-- The types come from 001. This file used to create them again, which made a
-- fresh database impossible to migrate: the second CREATE TYPE fails the moment
-- 001 has run. Found on 2026-12-08 while building the Phase 6 import, fixed here
-- and re-accepted with `npm run migrate -- --accept-edits`. 'reversal' is the one
-- movement_type value 001 does not carry.
ALTER TYPE movement_type ADD VALUE IF NOT EXISTS 'reversal';

CREATE TABLE batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  production_date date NOT NULL,
  expiry_date date NOT NULL,                    -- computed once, never auto-recomputed
  shelf_life_months_at_creation smallint NOT NULL CHECK (shelf_life_months_at_creation > 0),
  shelf_life_version_id uuid REFERENCES item_shelf_life(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (warehouse_id, item_id, production_date),
  CHECK (expiry_date > production_date)
);

CREATE TABLE batch_balances (
  batch_id uuid PRIMARY KEY REFERENCES batches(id) ON DELETE RESTRICT,
  qty_on_hand integer NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  row_version integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Plan section 5.6. The unique constraint above already serves the FEFO lookup
-- and the batch picker; this index is the explicit named one the plan asks for.
CREATE INDEX idx_batches_wh_item_prod ON batches (warehouse_id, item_id, production_date);
CREATE INDEX idx_batches_expiry ON batches (warehouse_id, expiry_date);
CREATE INDEX idx_batches_item ON batches (item_id);
