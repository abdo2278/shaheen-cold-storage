-- 086_company_identity.sql
-- The company that owns the paper (plan section 7.21: settings are data).
--
-- Every printed document carries these in its header band. The two names are
-- separate because the sheet is printed in Arabic and in English and the owner's
-- brand is not a translation of his Arabic name: the logo itself says "shaheen
-- group" while the warehouse is مخزن شاهين.
--
-- The address, the phone and the register start empty on purpose. An empty field
-- draws nothing on the page; a placeholder that looks like a real address would
-- be worse than a blank line, and the owner has not given these yet.
INSERT INTO settings (key, value_json) VALUES
  ('company.nameAr',     '"مخزن شاهين"'::jsonb),
  ('company.nameEn',     '"shaheen group"'::jsonb),
  ('company.address',    '""'::jsonb),
  ('company.phone',      '""'::jsonb),
  ('company.registerNo', '""'::jsonb),
  ('company.logoPath',   '""'::jsonb)
ON CONFLICT (key) DO NOTHING;
