// Admin → Buses & trains: every trip with its numbers, one trip with its bookings, and cancelling a trip.
// One module for both kinds (bus, train): the rules are written once. Mounted inside /api/admin
// (admin.routes.js): GET /bus/trips?status=…, GET /bus/trips/:id, POST /bus/trips/:id/cancel (and /train/…).
//
// Cancelling: the trip row is locked FIRST, then its bookings (the lock order every booking change on a
// trip uses: trip, then booking; a payment arriving at the same moment waits, then sees the booking
// cancelled and is refunded itself). Every active booking is cancelled and its seats freed; every PAID
// one is refunded ('trip_cancelled'), recorded in the same transaction, processed after the commit.
import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/db.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../lib/errors.js';
import { refundOnCancel, requestRefund } from '../booking-payments/booking-payments.js';
import * as busRepo from '../bus/bus.repository.js';
import * as trainRepo from '../train/train.repository.js';

const KINDS = {
  bus: {
    trips: 'bus_trips',
    bookings: 'bus_bookings',
    repo: busRepo,
    code: 'BUS',
    // seats in confirmed bookings / all seats
    sold: `(SELECT count(*) FROM bus_booking_seats AS s JOIN bus_bookings AS b ON b.id = s.booking_id
              WHERE s.trip_id = t.id AND s.active AND b.status = 'confirmed')::int`,
    capacity: 'cardinality(t.seat_labels)',
    describe: (r) => ({ operator: r.operator, busNumber: r.bus_number, berthType: r.berth_type, decks: r.decks, farePaise: r.fare_paise }),
  },
  train: {
    trips: 'train_trips',
    bookings: 'train_bookings',
    repo: trainRepo,
    code: 'TRAIN',
    sold: `(SELECT count(*) FROM train_booking_berths AS x JOIN train_bookings AS b ON b.id = x.booking_id
              WHERE x.trip_id = t.id AND x.active AND b.status = 'confirmed')::int`,
    capacity: '(SELECT sum(cardinality(c.berth_labels)) FROM train_trip_classes AS c WHERE c.trip_id = t.id)::int',
    describe: (r) => ({ trainNumber: r.train_number, trainName: r.train_name }),
  },
};

const STATUS_FILTER = {
  upcoming: 't.cancelled_at IS NULL AND t.departs_at > now()',
  departed: 't.cancelled_at IS NULL AND t.departs_at <= now()',
  cancelled: 't.cancelled_at IS NOT NULL',
};

function summary(kind, r) {
  return {
    id: Number(r.id),
    kind,
    ...KINDS[kind].describe(r),
    from: r.origin,
    to: r.destination,
    departsAt: r.departs_at,
    arrivesAt: r.arrives_at,
    capacity: r.capacity,
    sold: r.sold,
    activeBookings: r.active_bookings,
    revenuePaise: Number(r.revenue_paise),
    status: r.cancelled_at ? 'cancelled' : new Date(r.departs_at) <= new Date() ? 'departed' : 'upcoming',
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
  };
}

function statsSql(kind) {
  const k = KINDS[kind];
  return `SELECT t.*, ${k.capacity} AS capacity, ${k.sold} AS sold,
       (SELECT count(*) FROM ${k.bookings} AS b WHERE b.trip_id = t.id AND b.status IN ('held', 'confirmed'))::int AS active_bookings,
       -- money kept: paid bookings that are still confirmed (a refunded one no longer counts)
       (SELECT coalesce(sum(b.amount_paise), 0) FROM ${k.bookings} AS b
          WHERE b.trip_id = t.id AND b.status = 'confirmed' AND b.paid_at IS NOT NULL) AS revenue_paise
     FROM ${k.trips} AS t`;
}

export async function listTrips(kind, status = 'upcoming') {
  const order = status === 'upcoming' ? 't.departs_at, t.id' : 't.departs_at DESC, t.id DESC';
  const { rows } = await pool.query(`${statsSql(kind)} WHERE ${STATUS_FILTER[status]} ORDER BY ${order} LIMIT 200`);
  return rows.map((r) => summary(kind, r));
}

export async function getTripDetail(kind, id) {
  const k = KINDS[kind];
  const { rows } = await pool.query(`${statsSql(kind)} WHERE t.id = $1`, [id]);
  if (!rows[0]) throw new AppError(404, `${k.code}_TRIP_NOT_FOUND`, `No ${kind} trip with this id`);
  const { rows: ids } = await pool.query(`SELECT b.id, b.user_id, u.email FROM ${k.bookings} AS b JOIN users AS u ON u.id = b.user_id WHERE b.trip_id = $1 ORDER BY b.created_at DESC, b.id DESC`, [id]);
  const bookings = [];
  for (const { id: bookingId, user_id: userId, email } of ids) {
    const b = await k.repo.findBooking(pool, Number(bookingId), Number(userId));
    if (!b) continue;
    bookings.push({
      id: b.id,
      status: b.status,
      customerEmail: email,
      amountPaise: b.amountPaise,
      paid: Boolean(b.paidAt),
      refund: b.refund,
      pnr: b.pnr ?? null,
      classCode: b.classCode ?? null,
      createdAt: b.createdAt,
      // seats (bus) or berths (train), with the passenger in each once given
      places: (b.seats ?? b.berths ?? []).map((p) => ({ label: p.label ?? p.berth, name: p.name ?? p.passenger?.name ?? null, age: p.age ?? p.passenger?.age ?? null, gender: p.gender ?? p.passenger?.gender ?? null })),
    });
  }
  return { trip: summary(kind, rows[0]), bookings };
}

export async function cancelTrip(kind, id, reason) {
  const k = KINDS[kind];
  const refundIds = await withTransaction(async (client) => {
    const { rows } = await client.query(`SELECT id, departs_at, cancelled_at FROM ${k.trips} WHERE id = $1 FOR UPDATE`, [id]); // the trip FIRST
    const trip = rows[0];
    if (!trip) throw new AppError(404, `${k.code}_TRIP_NOT_FOUND`, `No ${kind} trip with this id`);
    if (trip.cancelled_at) throw new AppError(409, `${k.code}_TRIP_ALREADY_CANCELLED`, 'This trip is already cancelled');
    if (new Date(trip.departs_at) <= new Date()) throw new AppError(409, `${k.code}_TRIP_DEPARTED`, 'This trip has already left');
    await client.query(`UPDATE ${k.trips} SET cancelled_at = now(), cancel_reason = $2 WHERE id = $1`, [id, reason]);
    // then its bookings
    const { rows: active } = await client.query(`SELECT id, user_id FROM ${k.bookings} WHERE trip_id = $1 AND status IN ('held', 'confirmed') ORDER BY id FOR UPDATE`, [id]);
    const refunds = [];
    for (const row of active) {
      const booking = await k.repo.findBooking(client, Number(row.id), Number(row.user_id));
      const refundId = await refundOnCancel(client, kind, booking, 'trip_cancelled'); // paid → the money goes back
      if (refundId) refunds.push(refundId);
      await k.repo.cancelBooking(client, booking.id); // cancelled, its seats freed
    }
    return refunds;
  });
  for (const refundId of refundIds) await requestRefund(refundId); // after the commit
  return { ...(await getTripDetail(kind, id)), refundsStarted: refundIds.length };
}

// ---------- routes (mounted inside the admin router: admins only, writes audited) ----------
const listQuery = z.object({ status: z.enum(['upcoming', 'departed', 'cancelled']).default('upcoming') });
const idParams = z.object({ id: z.coerce.number().int().positive() });
const cancelBody = z.object({ reason: z.string().trim().min(3, 'Say why (at least 3 characters)').max(500) });

export const adminTripsRouter = Router();
for (const kind of Object.keys(KINDS)) {
  adminTripsRouter.get(`/${kind}/trips`, validate({ query: listQuery }), async (req, res) => {
    res.json({ trips: await listTrips(kind, req.validated.query.status) });
  });
  adminTripsRouter.get(`/${kind}/trips/:id`, validate({ params: idParams }), async (req, res) => {
    res.json(await getTripDetail(kind, req.validated.params.id));
  });
  adminTripsRouter.post(`/${kind}/trips/:id/cancel`, validate({ params: idParams, body: cancelBody }), async (req, res) => {
    const result = await cancelTrip(kind, req.validated.params.id, req.validated.body.reason);
    res.locals.auditDetails = { cancelledBookings: result.bookings.filter((b) => b.status === 'cancelled').length, refundsStarted: result.refundsStarted };
    res.json(result);
  });
}
