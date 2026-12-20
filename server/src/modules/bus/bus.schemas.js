import { emailSchema } from '../auth/auth.schemas.js';
import { contactPhone } from '../../lib/contactPhone.js';
// Validation for the bus module: what every request must look like before it reaches the service.
import { z } from 'zod';
import { isPastTravelDate } from '../../lib/indiaDate.js';
import { FARE_LIMITS_PAISE, maxFareMessage } from '../../lib/fareLimits.js';
import { blankToUndefined } from '../../lib/tripListing.js';

export const MAX_SEATS_PER_BOOKING = 6;
const SEAT = /^[LU]?[1-9][0-9]?[A-F]$/; // [deck L/U on a two-deck bus] row 1–99 + column A–F, e.g. "7C", "U3A"
export const MAX_PLACES = 90; // seats or berths per bus, both decks together
const city = z.string().trim().min(2, 'At least 2 characters').max(60);

export const idParamsSchema = z.object({ id: z.coerce.number().int().positive() });

// Every filter is optional (lib/tripListing.js): nothing = the upcoming trips of the next 30 days.
const optional = (schema) => z.preprocess(blankToUndefined, schema.optional());
export const searchQuerySchema = z
  .object({
    from: optional(city),
    to: optional(city),
    date: optional(z.iso.date('Use YYYY-MM-DD')),
  })
  .refine((q) => !q.from || !q.to || q.from.toLowerCase() !== q.to.toLowerCase(), { message: 'From and to must differ', path: ['to'] })
  .refine((q) => !q.date || !isPastTravelDate(q.date), { message: 'Choose today or a later date', path: ['date'] });

export const holdBodySchema = z.object({
  seats: z
    .array(z.string().trim().toUpperCase().regex(SEAT, 'A seat looks like 7C'))
    .min(1, 'Choose at least one seat')
    .max(MAX_SEATS_PER_BOOKING, `At most ${MAX_SEATS_PER_BOOKING} seats per booking`)
    .refine((seats) => new Set(seats).size === seats.length, 'A seat is listed twice'),
});

export const confirmBodySchema = z.object({
  passengers: z
    .array(
      z.object({
        seat: z.string().trim().toUpperCase().regex(SEAT, 'A seat looks like 7C'),
        name: z.string().trim().min(2, 'At least 2 characters').max(60),
        age: z.number().int().min(1).max(120),
        gender: z.enum(['female', 'male', 'other']),
      }),
    )
    .min(1)
    .max(MAX_SEATS_PER_BOOKING),
  contactPhone,
  contactEmail: emailSchema,
});

// Admins: a new trip. The seat map is rows × columns: 10 rows of "ABCD" → 1A, 1B, … 10D.
export const createTripSchema = z
  .object({
    operator: z.string().trim().min(2).max(80),
    busNumber: z.string().trim().min(2).max(20),
    from: city,
    to: city,
    departsAt: z.iso.datetime({ offset: true }),
    arrivesAt: z.iso.datetime({ offset: true }),
    farePaise: z.number().int().min(0).max(FARE_LIMITS_PAISE.bus, maxFareMessage('bus')),
    rows: z.number().int().min(1).max(15),
    seatColumns: z
      .string()
      .regex(/^[A-F]{1,6}$/, 'Column letters A–F, e.g. ABCD')
      .refine((c) => new Set(c).size === c.length, 'A column letter is repeated')
      .default('ABCD'),
    berthType: z.enum(['seater', 'sleeper']).default('seater'), // seats, or sleeper berths (beds)
    decks: z.number().int().min(1).max(2).default(1), // 2 = a lower and an upper deck
  })
  .refine((t) => t.rows * t.seatColumns.length * t.decks <= MAX_PLACES, { message: `At most ${MAX_PLACES} seats or berths per bus (both decks together)`, path: ['rows'] })
  .refine((t) => t.from.toLowerCase() !== t.to.toLowerCase(), { message: 'From and to must differ', path: ['to'] })
  .refine((t) => new Date(t.arrivesAt) > new Date(t.departsAt), { message: 'Must arrive after it departs', path: ['arrivesAt'] });
