-- 015_settings.sql
-- Thresholds, approval rules and tolerances as data (plan sections 5.1 and 7.21).
--
-- The plan puts settings in migration 070 together with audit_log, idempotency
-- keys and the PDF queue. Phase 1 needs settings (an approval threshold is read
-- by the approval rule) and audit_log (every write route writes an audit row),
-- so those two tables are created inside the 001-020 range that Phase 1 owns.
-- 070 will add idempotency_keys and pdf_jobs when Phase 3 needs them.

CREATE TABLE settings (
  key text PRIMARY KEY,
  value_json jsonb NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The defaults are the settings catalogue in plan appendix A, table 102. The
-- same list lives in src/lib/settings-catalogue.ts, which holds the type and
-- the bounds for each key; a test asserts the two agree.
INSERT INTO settings (key, value_json) VALUES
  ('expiry.thresholds.red',                  '30'::jsonb),
  ('expiry.thresholds.orange',               '60'::jsonb),
  ('expiry.thresholds.yellow',               '90'::jsonb),
  ('approval.cartonThreshold',               '25'::jsonb),
  ('approval.requireOverrideApproval',       'true'::jsonb),
  ('approval.requireAdjustmentApproval',     'true'::jsonb),
  ('approval.countVarianceTolerance',        '2'::jsonb),
  ('approval.requireScanForOutflow',         'true'::jsonb),
  ('approval.requireApprovalOutsideAssigned','true'::jsonb),
  ('approval.agingHours',                    '24'::jsonb),
  ('stock.allowNegativeOverride',            'false'::jsonb),
  ('permits.scope',                          '"per_warehouse_year"'::jsonb),
  ('permits.gapWarningThreshold',            '10'::jsonb),
  ('files.maxUploadMb',                      '10'::jsonb),
  ('files.pdfRetentionMonths',               '24'::jsonb),
  ('backup.warnAfterHours',                  '26'::jsonb),
  ('backup.failAfterHours',                  '48'::jsonb),
  ('sync.offlineStaleHours',                 '12'::jsonb),
  ('sync.minAppVersion',                     '"1.0.0"'::jsonb),
  ('ui.defaultLocale',                       '"ar"'::jsonb),
  ('report.dailyHour',                       '6'::jsonb)
ON CONFLICT (key) DO NOTHING;
