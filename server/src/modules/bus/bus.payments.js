// Payment adapter for bus bookings.
import { registerPaymentTarget } from '../booking-payments/booking-payments.js';

registerPaymentTarget('bus', {
  bookings: 'bus_bookings',
  seats: 'bus_booking_seats',
  seatColumn: 'seat_label',
  trips: 'bus_trips',
});
