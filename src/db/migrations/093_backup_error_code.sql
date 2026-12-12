-- 093_backup_error_code.sql
-- Why a copy failed, as a code the screen can say in Arabic or English.
--
-- The error column already holds the machine's own English sentence, which is
-- what the log and a support call need. The screen used to print that sentence
-- as it was, so an Arabic page carried an English line (owner, 2026-12-12). The
-- code travels beside it; the screen speaks from the code and keeps the sentence
-- for the log. A row written before this column existed has no code and shows
-- the generic line instead of English.
ALTER TABLE backups ADD COLUMN IF NOT EXISTS error_code text;
