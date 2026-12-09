-- 082_opening_reason_arabic.sql
-- The opening balance reason was written in English.
--
-- Creating a batch with an opening quantity writes a movement with the reason
-- "opening quantity". The ledger shows that text under السبب, so every opening
-- balance on an Arabic screen carried an English sentence. New rows are written
-- as رصيد افتتاحي; this brings the rows already in the database to the same
-- wording.
--
-- The append-only trigger refuses UPDATE even for the owner (040), so it is
-- disabled for this one statement, the same way 061 and 078 touch movements.
-- Nothing but the wording of that one reason changes: no quantity, no date, no
-- balance moves.
--
-- Safe to run more than once: after the first run no row matches the WHERE
-- clause, so a second run changes nothing. Only the exact literal the app wrote
-- is touched, so a reason the owner typed himself is never rewritten.

ALTER TABLE movements DISABLE TRIGGER movements_append_only;

UPDATE movements
   SET reason = 'رصيد افتتاحي'
 WHERE reason = 'opening quantity';

ALTER TABLE movements ENABLE TRIGGER movements_append_only;
