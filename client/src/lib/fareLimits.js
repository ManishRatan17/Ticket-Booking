// The highest fare ONE ticket may have, per kind (whole paise: ₹1 = 100 paise). The server decides
// (server/src/lib/fareLimits.js, and the database rules of migration 022); this copy only lets the admin
// forms say the limit before the server has to refuse. fareLimits.test.js checks it equals the server's.
export const FARE_LIMITS_PAISE = Object.freeze({
  event: 10_000_000, // ₹1,00,000 per ticket
  flight: 5_000_000, // ₹50,000 per seat (not bookable yet)
  movie: 1_000_000, // ₹10,000 per seat (not bookable yet)
  train: 1_000_000, // ₹10,000 per berth, in every class
  bus: 1_000_000, // ₹10,000 per seat or berth
})

// The limit in rupees, for an input's max="…".
export const maxFareRupees = (kind) => FARE_LIMITS_PAISE[kind] / 100

// "Up to ₹10,000": under a fare box.
export const fareHint = (kind) => `Up to ₹${new Intl.NumberFormat('en-IN').format(maxFareRupees(kind))}`
