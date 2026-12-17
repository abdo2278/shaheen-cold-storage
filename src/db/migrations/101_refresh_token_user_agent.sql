-- What the client said it was when the session started.
--
-- The session list has to tell one signed-in device from another. The only label
-- the server already receives without asking anyone for anything new is the
-- User-Agent header every browser sends on its own, so that is what is kept, on
-- the token row. The family is the session; its latest row carries the label.
ALTER TABLE refresh_tokens ADD COLUMN user_agent text;
