-- Permit alerts move from Twilio text messages to email (Resend). See README "Email alerts".
-- phone_e164 stays NOT NULL: rebuilding the trackers table on D1 would cascade-delete
-- tracker_dates. New email trackers store '' there.
ALTER TABLE trackers ADD COLUMN email TEXT;
ALTER TABLE trackers ADD COLUMN confirm_token_hash TEXT;
ALTER TABLE trackers ADD COLUMN unsubscribe_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS trackers_confirm_token ON trackers (confirm_token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS trackers_unsubscribe_token ON trackers (unsubscribe_token);
CREATE INDEX IF NOT EXISTS trackers_email ON trackers (email);
-- Old text-message trackers can no longer be reached, so they stop instead of failing quietly.
UPDATE trackers SET status = 'paused', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE email IS NULL AND status IN ('pending', 'active');
