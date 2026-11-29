-- 021: CANCELLING A BUS TRIP OR A TRAIN (admins). The trip keeps why it was cancelled; every paid
-- booking on it is refunded with the reason 'trip_cancelled'.
ALTER TABLE bus_trips ADD COLUMN cancel_reason TEXT CHECK (char_length(cancel_reason) <= 500);
ALTER TABLE train_trips ADD COLUMN cancel_reason TEXT CHECK (char_length(cancel_reason) <= 500);

ALTER TABLE refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN (
  'sold_out_after_expiry', 'purchase_limit', 'amount_mismatch', 'order_already_failed', 'event_cancelled',
  'booking_cancelled',    -- the customer cancelled a paid bus/train booking
  'seats_unavailable',    -- paid after the hold ran out, and the seats were taken by then
  'booking_not_payable',  -- paid for a booking that was already cancelled, or already paid
  'trip_cancelled'));     -- an admin cancelled the whole bus trip or train
