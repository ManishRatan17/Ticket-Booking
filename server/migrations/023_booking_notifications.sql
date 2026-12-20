-- A durable outbox. Only booking references are stored, never contact details.
CREATE TABLE booking_notifications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('bus','train')),
  booking_id BIGINT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email','sms')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','accepted','failed','unknown','skipped')),
  attempts INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  last_error TEXT,
  UNIQUE(kind, booking_id, channel)
);
CREATE INDEX booking_notifications_due ON booking_notifications(next_attempt_at)
  WHERE status IN ('pending','processing');
