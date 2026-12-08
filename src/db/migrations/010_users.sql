-- 010_users.sql
-- Accounts and sessions (plan section 5.4, listing 4).
--
-- Notes on two decisions:
--
--   * must_change_password defaults to true. Every account is created by the
--     admin with a temporary password, so the safe default is "must change".
--   * The CHECK on users says a user is either active or has a deactivation
--     timestamp. Deactivation is never a delete (plan section 6.7).

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE
    CHECK (username = lower(username) AND length(username) BETWEEN 3 AND 40),
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  role user_role NOT NULL,
  password_hash text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  deactivated_at timestamptz,
  failed_attempts smallint NOT NULL DEFAULT 0,
  locked_until timestamptz,
  token_epoch integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (is_active OR deactivated_at IS NOT NULL)
);

-- Refresh tokens: opaque 256-bit values, stored only as a SHA-256 hash, rotated
-- on every use. family_id groups the chain so a reused token can revoke the
-- whole family (plan section 6.5).
CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_hash bytea NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by uuid REFERENCES refresh_tokens(id) ON DELETE RESTRICT,
  device_id text
);

-- Not in the plan's index list (section 5.6) because that list covers the hot
-- reads; this one covers the hot write. Every logout, password change and
-- deactivation revokes "all live tokens for this user", which is this index.
CREATE INDEX idx_refresh_tokens_live ON refresh_tokens (user_id) WHERE revoked_at IS NULL;
