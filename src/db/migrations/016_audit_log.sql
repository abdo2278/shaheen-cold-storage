-- 016_audit_log.sql
-- The append-only audit trail (plan section 6.6).
--
-- Three things make it append-only, in increasing strength:
--   1. There is no UPDATE or DELETE route in the API.
--   2. The app role is not granted UPDATE or DELETE (src/db/grants.ts).
--   3. This trigger raises on any UPDATE or DELETE, for every role including the
--      table owner. That is the "defence in depth" line from plan listing 11.
--
-- What it still cannot stop: someone with Administrator rights on the PC can
-- TRUNCATE the table or restore an older backup. Row-level triggers do not fire
-- on TRUNCATE. That residual risk is accepted and written down in section 6.6;
-- the hash chain is what makes such an edit visible afterwards.

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role_at_time user_role NOT NULL,
  action text NOT NULL,           -- 'movement.post', 'approval.bulk_approve', 'auth.login_succeeded'
  entity text NOT NULL,
  entity_id text,
  before_json jsonb,
  after_json jsonb,
  request_id text,
  device_id text,
  prev_hash bytea,
  row_hash bytea NOT NULL
);

CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'append-only table: % on % is not allowed', TG_OP, TG_TABLE_NAME;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Plan section 5.6: the history panel on any record, and the export by user.
CREATE INDEX idx_audit_entity ON audit_log (entity, entity_id, occurred_at);
CREATE INDEX idx_audit_actor ON audit_log (actor_user_id, occurred_at);
