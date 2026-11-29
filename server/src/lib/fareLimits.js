// The highest fare ONE ticket may have, per kind (whole paise: ₹1 = 100 paise). One list for the whole
// server: the request checks (the zod schemas of events, bus and train) use it, and migration 022 puts the
// same numbers into the database as CHECK rules (a test compares the two). The client keeps a copy for its
// forms (client/src/lib/fareLimits.js); a client test compares that copy with this file.
export const FARE_LIMITS_PAISE = Object.freeze({
  event: 10_000_000, // ₹1,00,000 per ticket
  flight: 5_000_000, // ₹50,000 per seat (flights can't be booked yet: the limit waits for them)
  movie: 1_000_000, // ₹10,000 per seat (movies can't be booked yet)
  train: 1_000_000, // ₹10,000 per berth, in every class
  bus: 1_000_000, // ₹10,000 per seat or berth
});

const UNIT = { event: 'ticket', flight: 'seat', movie: 'seat', train: 'berth', bus: 'seat' };

// "₹1,00,000": Indian digit grouping.
export function rupees(paise) {
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(paise / 100)}`;
}

// The message a too-high fare gets: "A fare can be at most ₹10,000 per berth".
export function maxFareMessage(kind) {
  return `A fare can be at most ${rupees(FARE_LIMITS_PAISE[kind])} per ${UNIT[kind]}`;
}
