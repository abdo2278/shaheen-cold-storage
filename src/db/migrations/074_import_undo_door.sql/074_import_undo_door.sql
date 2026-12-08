-- The append-only guard on movements gets exactly one door: the import undo.
--
-- movements refuses DELETE so that a movement can only be corrected by another
-- movement. That rule stays for everything except the trial import the owner asked
-- to be able to clear. The door opens only when the session sets
-- shaheen.import_undo = 'on', which only import_undo_run() does, inside its own
-- transaction, and only for the movements table. audit_log keeps the absolute rule.
--
-- This file also carries the function again with that flag set, because a migration
-- that has already run is not edited in place.

CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'movements' AND current_setting('shaheen.import_undo', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'append-only table: % on % is not allowed', TG_OP, TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION import_undo_run(p_run uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_movements integer := 0;
  v_batches integer := 0;
  v_items integer := 0;
  v_permits integer := 0;
BEGIN
  -- Open the one door in the append-only guard, for this transaction only.
  PERFORM set_config('shaheen.import_undo', 'on', true);
  -- Shelf life versions the import created for its own items go first: an item
  -- cannot be deleted while its shelf life rows point at it.
  DELETE FROM item_shelf_life sl
   WHERE EXISTS (SELECT 1 FROM items i WHERE i.id = sl.item_id AND i.import_run_id = p_run);

  DELETE FROM movements WHERE import_run_id = p_run;
  GET DIAGNOSTICS v_movements = ROW_COUNT;

  DELETE FROM batch_balances
   WHERE batch_id IN (SELECT id FROM batches WHERE import_run_id = p_run);

  DELETE FROM batches WHERE import_run_id = p_run;
  GET DIAGNOSTICS v_batches = ROW_COUNT;

  DELETE FROM items i
   WHERE i.import_run_id = p_run
     AND NOT EXISTS (SELECT 1 FROM batches b WHERE b.item_id = i.id);
  GET DIAGNOSTICS v_items = ROW_COUNT;

  DELETE FROM permits p
   WHERE p.import_run_id = p_run
     AND NOT EXISTS (SELECT 1 FROM movements m WHERE m.permit_id = p.id);
  GET DIAGNOSTICS v_permits = ROW_COUNT;

  RETURN jsonb_build_object(
    'movements', v_movements,
    'batches', v_batches,
    'items', v_items,
    'permits', v_permits
  );
END
$$;

GRANT EXECUTE ON FUNCTION import_undo_run(uuid) TO shaheen_app;
