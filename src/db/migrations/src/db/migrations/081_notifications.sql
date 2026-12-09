-- 081_notifications.sql
-- What the bell needs that the schema does not already hold.
--
-- Everything the bell shows is derived from the ledger and the permits when it
-- is read, so there is no notification table to keep in step with the data. Two
-- things are genuinely missing: the per-item minimum the owner wants to hear
-- about, and the record of what a person has already dismissed.

-- The minimum is nullable on purpose. A catalogue imported from the workbook
-- never carried one, and an item with no minimum is simply not watched - the
-- honest default. The owner named 10 cartons as the starting figure, so that is
-- the default for the items that exist today and for new ones, and he can set it
-- per item or clear it.
ALTER TABLE items
  ADD COLUMN min_qty integer DEFAULT 10 CHECK (min_qty IS NULL OR min_qty >= 0);

COMMENT ON COLUMN items.min_qty IS
  'Cartons. The bell warns when a chamber''s stock of this item falls to or below this figure. NULL means the item is not watched.';

-- Dismissals only. A notification has no identity of its own: it exists because
-- a batch is negative or a permit is waiting. So the only thing worth storing is
-- the user's own decision that they have seen this one and do not want it again,
-- keyed by the stable key the derived notification carries.
CREATE TABLE notification_dismissals (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_key text NOT NULL
    CHECK (notification_key = btrim(notification_key) AND length(notification_key) BETWEEN 1 AND 200),
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, notification_key)
);

COMMENT ON TABLE notification_dismissals IS
  'One row per item a user has dismissed. The notification itself is derived on read; this is only the dismissal, and it is per user so one person clearing the bell does not clear it for the others.';
