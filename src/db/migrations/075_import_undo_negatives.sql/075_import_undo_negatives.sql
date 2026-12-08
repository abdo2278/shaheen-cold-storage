-- The undo also clears the run's own pending negative-batch rows, which point at
-- its batches and would otherwise block their deletion. A decided row is never
-- touched: the service refuses before it gets here.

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

  -- The run's own pending negative-batch records point at its batches, so they go
  -- first. The service has already refused if any of them had been decided.
  DELETE FROM batch_resolutions WHERE run_id = p_run AND resolution = 'pending';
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
