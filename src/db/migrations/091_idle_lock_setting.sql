-- 091_idle_lock_setting.sql
-- The idle lock period, as a setting the owner tunes in الإعدادات.
-- Data only: one settings row, no table or column changes. ON CONFLICT keeps a
-- value he has already typed if this runs twice.
INSERT INTO settings (key, value_json) VALUES
  ('session.idleLockMinutes', '30'::jsonb)
ON CONFLICT (key) DO NOTHING;
