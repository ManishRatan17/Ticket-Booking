import { env } from '../config/env.js';

export function enabled(channel) {
  const config = env.bookingNotifications;
  return config.enabled && config[channel];
}

export const confirmationChannels = () => ['email', 'sms'].filter(enabled);

// Called inside the transaction that changes the booking to confirmed.
export async function recordConfirmation(client, kind, bookingId) {
  const channels = confirmationChannels();
  if (!channels.length) return;
  await client.query(
    `INSERT INTO booking_notifications(kind, booking_id, channel)
     SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING`,
    [kind, bookingId, channels],
  );
}
