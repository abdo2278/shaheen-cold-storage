-- The one place the ledger may lose rows.
--
-- movements is append-only for the API role: no UPDATE, no DELETE, so a movement
-- can only be corrected by another movement. That is the right rule for the live
-- system, and it is the wrong rule for a trial import the owner asked to be able
-- to clear. So the exception is exactly one function, owned by the schema owner,
-- which deletes only rows tagged with one import run and nothing else. The API
-- role can call it; it cannot delete from movements any other way.
--
-- The refusals live in the service, where the message can say what to do about
-- it. This function only performs the deletion the service has already agreed to.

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
