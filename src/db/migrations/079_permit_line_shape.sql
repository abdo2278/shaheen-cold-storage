-- A permit's lines are not all alike.
--
-- The owner's workbook settled two things 077 left open. Eleven permits carry
-- lines dated on different days, so a line carries its own date and the header
-- reads the range. And a permit can hold lines that move in both directions (a
-- return on the same paper as a dispatch), so a line carries its direction too
-- and the header reports both instead of inventing one.
--
-- The rule that follows applies to what the app writes, not to what the workbook
-- already said: a line added to a draft permit must carry the header's direction
-- and may not be dated before the header. Imported permits keep their history.

ALTER TABLE permit_lines
  ADD COLUMN line_date date,
  ADD COLUMN direction movement_type;

COMMENT ON COLUMN permit_lines.line_date IS
  'The day this line moved. Null means the header date.';

COMMENT ON COLUMN permit_lines.direction IS
  'The direction of this line. Null means the header direction; a permit whose lines disagree reports both.';

CREATE INDEX ix_permit_lines_permit ON permit_lines (permit_id, position);
