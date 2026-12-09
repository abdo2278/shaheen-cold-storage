-- 083_users_last_seen.sql
-- When an account was last active, not just when it last signed in.
--
-- آخر نشاط on the users screen was read from the audit log's last
-- auth.login_succeeded, so it only moved on a fresh sign-in: someone working all
-- day inside an open session looked idle since the morning. This adds a column
-- the app writes on login and on every token refresh (the moment the session is
-- renewed), and backfills it from each account's last successful sign-in so no
-- row starts blank.
--
-- Additive and safe on an existing database: no token, family or password is
-- touched, nothing is revoked, and anyone signed in at the time keeps working.
-- Their row starts at their last sign-in and moves at their next refresh.

ALTER TABLE users ADD COLUMN last_seen_at timestamptz;

UPDATE users u
   SET last_seen_at = seen.last_login_at
  FROM (SELECT actor_user_id, max(occurred_at) AS last_login_at
          FROM audit_log
         WHERE action = 'auth.login_succeeded'
         GROUP BY actor_user_id) seen
 WHERE seen.actor_user_id = u.id;
