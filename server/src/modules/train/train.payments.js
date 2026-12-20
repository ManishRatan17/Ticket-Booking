// Payment adapter for train bookings.
import { randomInt } from 'node:crypto';
import { registerPaymentTarget } from '../booking-payments/booking-payments.js';

// 10 random digits. UNIQUE in the database: on the (1 in 9 billion) clash the payment transaction
// fails, the provider retries its webhook, and the retry draws a new number.
export const newPnr = () => String(randomInt(1_000_000_000, 10_000_000_000));

registerPaymentTarget('train', {
  bookings: 'train_bookings',
  seats: 'train_booking_berths',
  seatColumn: 'berth_label',
  trips: 'train_trips',
  async onPaid(client, bookingId) {
    await client.query('UPDATE train_bookings SET pnr = $2 WHERE id = $1 AND pnr IS NULL', [bookingId, newPnr()]);
  },
});
