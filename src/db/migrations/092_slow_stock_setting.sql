-- 092_slow_stock_setting.sql
-- How long stock may sit with nothing leaving it before the slow-moving list
-- names the batch, as a setting the owner tunes in الإعدادات.
-- Data only: one settings row, no table or column changes. ON CONFLICT keeps a
-- value he has already typed if this runs twice.
INSERT INTO settings (key, value_json) VALUES
  ('stock.slowMovingDays', '60'::jsonb)
ON CONFLICT (key) DO NOTHING;
