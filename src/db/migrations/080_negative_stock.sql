-- Stock may go negative, on purpose.
--
-- The owner's rule: a line that asks for more than the chamber holds does not
-- stop the paper. The line posts, the balance drops below zero, and the app
-- shows that negative quantity with a warning so he can see it and correct it
-- himself with an adjustment or a zeroing.
--
-- 030 put a CHECK on qty_on_hand to make a negative balance impossible at the
-- storage layer. That is the constraint this removes: the app no longer refuses
-- the dispatch, so the database must not refuse the arithmetic either.

DO $$
DECLARE
  guard record;
BEGIN
  FOR guard IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'batch_balances'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%qty_on_hand%'
  LOOP
    EXECUTE format('ALTER TABLE batch_balances DROP CONSTRAINT %I', guard.conname);
  END LOOP;
END
$$;

COMMENT ON COLUMN batch_balances.qty_on_hand IS
  'Cartons on hand. May be negative: a dispatch larger than the chamber held is recorded rather than refused, and the negative is shown with a warning so the owner can correct it with an adjustment.';
