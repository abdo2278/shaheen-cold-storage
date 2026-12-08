-- 020_master_data.sql
-- Chambers, categories, items, shelf-life versions, destinations (plan section
-- 5.4, listing 4).
--
-- One ordering fix against the plan's listing: the plan creates
-- user_warehouses in 010_users.sql, but that table references warehouses, which
-- is created here in 020. A forward-only migration cannot reference a table
-- that does not exist yet, so user_warehouses is created at the end of this
-- file, right after warehouses. Nothing else about the table changes.

CREATE TABLE warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,          -- 'CH01' .. 'CH10'
  name_ar text NOT NULL,              -- chamber label, e.g. Anbar 1
  name_en text,
  supervisor_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  opening_inventory_date date,
  is_active boolean NOT NULL DEFAULT true,
  sort_order smallint NOT NULL DEFAULT 0
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL,
  name_en text,
  sort_order smallint NOT NULL DEFAULT 0
);

CREATE TABLE items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  unit text NOT NULL DEFAULT 'carton' CHECK (unit = 'carton'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per shelf-life change, never an edit (plan section 5.10). The UNIQUE
-- is what produces 409 SHELF_LIFE_OVERLAP when two versions claim the same
-- effective date.
CREATE TABLE item_shelf_life (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  months smallint NOT NULL CHECK (months BETWEEN 1 AND 60),
  effective_from date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, effective_from)
);

CREATE TABLE destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL,
  name_en text,
  is_active boolean NOT NULL DEFAULT true
);

-- Storekeeper to chamber scope (plan section 6.3). A storekeeper sees and can
-- dispatch from exactly the chambers listed here; the admin assigns them.
CREATE TABLE user_warehouses (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, warehouse_id)
);

-- The shelf life in force today for each item: the newest version whose
-- effective_from is not in the future (plan listing 13). Batches keep the
-- version they were created with, so this view answers "what is the rule now",
-- never "what was the rule then".
CREATE VIEW item_shelf_life_current AS
SELECT DISTINCT ON (item_id)
  item_id,
  id AS version_id,
  months,
  effective_from
FROM item_shelf_life
WHERE effective_from <= CURRENT_DATE
ORDER BY item_id, effective_from DESC;

-- Plan section 5.6 lists idx_batches_* and idx_movements_* for Phase 2. The two
-- master-data reads that exist today are the item list by category and the
-- shelf-life history by item.
CREATE INDEX idx_items_category ON items (category_id);
CREATE INDEX idx_item_shelf_life_item ON item_shelf_life (item_id, effective_from DESC);
