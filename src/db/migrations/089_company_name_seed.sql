-- 089_company_name_seed.sql
-- The company's Arabic name, corrected (owner, 2026-12-10).
--
-- 086 seeded it as مخزن شاهين. The owner has corrected the name: the paper must
-- read ثلاجة الإسلامية 1. 086 cannot be edited to carry the new name, because it
-- has already run on the office and test databases and the runner refuses a file
-- whose content changed after it was applied, so the row is moved here instead.
--
-- It moves only while the row still holds the old seed. A name the owner typed
-- in the settings screen is his, and this migration leaves it alone.
UPDATE settings
   SET value_json = '"ثلاجة الإسلامية 1"'::jsonb,
       updated_at = now()
 WHERE key = 'company.nameAr'
   AND value_json = '"مخزن شاهين"'::jsonb;
