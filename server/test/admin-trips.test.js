// Admin → Buses & trains (admin.trips.js): the trip list with its numbers, one trip with its bookings,
// and cancelling a trip: every booking cancelled, every paid one refunded, the seats freed. Requires Docker.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { closeConnections } from '../src/config/connections.js';
import { createSignedInUsers } from '../test-support/users.js';
import { holdWhileCreatingAdmins } from '../test-support/admin-lock.js';

const RUN = `test-atrips-${randomUUID().slice(0, 8)}`;
let server, baseUrl, admin, admin2, releaseAdminsLock;
let n = 0;

before(async () => {
  await runMigrations({ log: () => {} });
  server = createApp().listen(0);
  baseUrl = `http://localhost:${server.address().port}`;
  releaseAdminsLock = await holdWhileCreatingAdmins();
  [admin, admin2] = await createSignedInUsers(2, { prefix: `${RUN}-admin`, role: 'admin' });
});

after(async () => {
  try {
    await pool.query(`DELETE FROM refunds WHERE booking_kind = 'bus' AND booking_id IN (SELECT b.id FROM bus_bookings b JOIN bus_trips t ON t.id = b.trip_id WHERE t.operator LIKE $1)`, [`${RUN}%`]);
    await pool.query(`DELETE FROM refunds WHERE booking_kind = 'train' AND booking_id IN (SELECT b.id FROM train_bookings b JOIN train_trips t ON t.id = b.trip_id WHERE t.train_name LIKE $1)`, [`${RUN}%`]);
    await pool.query('DELETE FROM bus_trips WHERE operator LIKE $1', [`${RUN}%`]);
    await pool.query('DELETE FROM train_trips WHERE train_name LIKE $1', [`${RUN}%`]);
    await pool.query("UPDATE users SET role = 'user' WHERE email LIKE $1", [`${RUN}%`]);
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`${RUN}%`]);
  } finally {
    await releaseAdminsLock?.();
    server.close();
    await closeConnections();
  }
});

const users = (count) => createSignedInUsers(count, { prefix: `${RUN}-${++n}` });
async function api(method, path, { as, body, key } = {}) {
  const headers = {};
  if (as) headers.Cookie = as.cookie;
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const inDays = (d, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();

async function busTrip({ farePaise = 50_000 } = {}) {
  const res = await api('POST', '/api/admin/bus/trips', {
    as: admin,
    body: { operator: `${RUN} Travels ${++n}`, busNumber: 'MH12 AB 1', from: `Pune ${RUN}-${n}`, to: `Goa ${RUN}-${n}`, departsAt: inDays(3), arrivesAt: inDays(3, 8), farePaise, rows: 3, seatColumns: 'ABCD' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.trip;
}
async function trainTrip() {
  const res = await api('POST', '/api/admin/train/trips', {
    as: admin,
    body: { trainNumber: '12123', trainName: `${RUN} Queen ${++n}`, from: `Mumbai ${RUN}-${n}`, to: `Pune ${RUN}-${n}`, departsAt: inDays(4), arrivesAt: inDays(4, 3), classes: [{ code: 'SL', farePaise: 75_000, coaches: 1, berthsPerCoach: 10 }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.trip;
}
async function payAndWait(kind, as, bookingId) {
  assert.equal((await api('POST', `/api/${kind}/bookings/${bookingId}/pay/fake`, { as, body: { outcome: 'success' } })).status, 202);
  for (let i = 0; i < 150; i++) {
    const b = (await api('GET', `/api/${kind}/bookings/${bookingId}`, { as })).body.booking;
    if (b.status !== 'held') return b;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('the payment never confirmed the booking');
}
// a paid bus booking (2 seats) and an unpaid hold (1 seat) on one trip
async function busWithBookings() {
  const t = await busTrip();
  const [ann, bob] = await users(2);
  const paid = (await api('POST', `/api/bus/trips/${t.id}/holds`, { as: ann, body: { seats: ['1A', '1B'] }, key: randomUUID() })).body.booking;
  await api('POST', `/api/bus/bookings/${paid.id}/confirm`, { as: ann, body: { contactEmail: 'friend@example.com', contactPhone: '9876543210', passengers: [{ seat: '1A', name: 'Ann Sharma', age: 30, gender: 'female' }, { seat: '1B', name: 'Ravi Sharma', age: 33, gender: 'male' }] } });
  assert.equal((await payAndWait('bus', ann, paid.id)).status, 'confirmed');
  const held = (await api('POST', `/api/bus/trips/${t.id}/holds`, { as: bob, body: { seats: ['2C'] }, key: randomUUID() })).body.booking;
  return { t, ann, bob, paid, held };
}

test('admins only: a customer gets 403 on the list, a trip and cancelling', async () => {
  const [cara] = await users(1);
  const t = await busTrip();
  assert.equal((await api('GET', '/api/admin/bus/trips', { as: cara })).status, 403);
  assert.equal((await api('GET', `/api/admin/bus/trips/${t.id}`, { as: cara })).status, 403);
  assert.equal((await api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: cara, body: { reason: 'nope' } })).status, 403);
});

test('the list and one trip: seats sold, active bookings, money kept, and every booking with its passengers', async () => {
  const { t, ann, bob, paid } = await busWithBookings();
  const listed = (await api('GET', '/api/admin/bus/trips', { as: admin })).body.trips.find((x) => x.id === t.id);
  assert.deepEqual([listed.status, listed.capacity, listed.sold, listed.activeBookings, listed.revenuePaise], ['upcoming', 12, 2, 2, paid.amountPaise]);

  const detail = (await api('GET', `/api/admin/bus/trips/${t.id}`, { as: admin })).body;
  assert.equal(detail.trip.id, t.id);
  const annsBooking = detail.bookings.find((b) => b.customerEmail === ann.email);
  assert.deepEqual([annsBooking.status, annsBooking.paid], ['confirmed', true]);
  assert.deepEqual(annsBooking.places.map((p) => [p.label, p.name]), [['1A', 'Ann Sharma'], ['1B', 'Ravi Sharma']]);
  assert.equal(detail.bookings.find((b) => b.customerEmail === bob.email).status, 'held');
  assert.equal((await api('GET', '/api/admin/bus/trips/999999999', { as: admin })).body.error.code, 'BUS_TRIP_NOT_FOUND');
});

test('cancel a bus trip: a reason is needed; every booking is cancelled, the paid one refunded (trip_cancelled), the seats freed', async () => {
  const { t, ann, paid, held } = await busWithBookings();
  assert.equal((await api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin, body: {} })).status, 400, 'a reason is needed');

  const res = await api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin, body: { reason: 'The bus broke down' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual([res.body.trip.status, res.body.trip.cancelReason, res.body.refundsStarted], ['cancelled', 'The bus broke down', 1]);
  assert.ok(res.body.bookings.every((b) => b.status === 'cancelled'));

  const refund = (await pool.query("SELECT reason, amount_paise FROM refunds WHERE booking_kind = 'bus' AND booking_id = $1", [paid.id])).rows;
  assert.deepEqual(refund.map((r) => [r.reason, r.amount_paise]), [['trip_cancelled', paid.amountPaise]], 'the paid booking is refunded in full');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM refunds WHERE booking_kind = 'bus' AND booking_id = $1", [held.id])).rows[0].n, 0, 'nothing was paid for the hold');

  const freed = (await pool.query('SELECT count(*)::int AS n FROM bus_booking_seats WHERE trip_id = $1 AND active', [t.id])).rows[0].n;
  assert.equal(freed, 0, 'every seat freed');
  const [dan] = await users(1);
  assert.equal((await api('POST', `/api/bus/trips/${t.id}/holds`, { as: dan, body: { seats: ['3A'] }, key: randomUUID() })).body.error.code, 'BUS_TRIP_CANCELLED', 'not bookable any more');
  const annSees = (await api('GET', `/api/bus/bookings/${paid.id}`, { as: ann })).body.booking;
  assert.deepEqual([annSees.status, annSees.refund?.reason], ['cancelled', 'trip_cancelled'], 'the customer sees it cancelled and refunded');

  assert.equal((await api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin, body: { reason: 'again' } })).body.error.code, 'BUS_TRIP_ALREADY_CANCELLED');
  const cancelledList = (await api('GET', '/api/admin/bus/trips?status=cancelled', { as: admin })).body.trips;
  assert.ok(cancelledList.some((x) => x.id === t.id));
  assert.ok(!(await api('GET', '/api/admin/bus/trips', { as: admin })).body.trips.some((x) => x.id === t.id), 'no longer upcoming');
  const audit = (await pool.query("SELECT details FROM admin_audit_log WHERE action = 'bus.trip.cancel' AND target_id = $1", [String(t.id)])).rows[0];
  assert.ok(audit, 'audited');
  assert.equal(audit.details.reason, 'The bus broke down');
});

test('a trip that has left cannot be cancelled (409)', async () => {
  const t = await busTrip();
  await pool.query("UPDATE bus_trips SET departs_at = now() - interval '1 hour', arrives_at = now() + interval '5 hours' WHERE id = $1", [t.id]);
  assert.equal((await api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin, body: { reason: 'too late' } })).body.error.code, 'BUS_TRIP_DEPARTED');
  assert.ok((await api('GET', '/api/admin/bus/trips?status=departed', { as: admin })).body.trips.some((x) => x.id === t.id));
});

test('cancel a train: the paid booking is refunded (trip_cancelled) and its berths freed', async () => {
  const t = await trainTrip();
  const [ann] = await users(1);
  const b = (await api('POST', `/api/train/trips/${t.id}/holds`, { as: ann, body: { classCode: 'SL', travellers: 2 }, key: randomUUID() })).body.booking;
  await api('POST', `/api/train/bookings/${b.id}/confirm`, { as: ann, body: { contactEmail: 'friend@example.com', contactPhone: '9876543210', passengers: [{ name: 'Ann Sharma', age: 30, gender: 'female' }, { name: 'Ravi Sharma', age: 33, gender: 'male' }] } });
  assert.equal((await payAndWait('train', ann, b.id)).status, 'confirmed');
  const detail = (await api('GET', `/api/admin/train/trips/${t.id}`, { as: admin })).body;
  assert.deepEqual([detail.trip.sold, detail.bookings[0].places.length, detail.bookings[0].places[0].name], [2, 2, 'Ann Sharma']);

  const res = await api('POST', `/api/admin/train/trips/${t.id}/cancel`, { as: admin, body: { reason: 'Track maintenance' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.refundsStarted, 1);
  const refund = (await pool.query("SELECT reason FROM refunds WHERE booking_kind = 'train' AND booking_id = $1", [b.id])).rows[0];
  assert.equal(refund.reason, 'trip_cancelled');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM train_booking_berths WHERE trip_id = $1 AND active', [t.id])).rows[0].n, 0);
});

test('two admins cancel the same trip at the same moment: exactly one succeeds, the paid booking is refunded once', async () => {
  const { t, paid } = await busWithBookings();
  const results = await Promise.allSettled([
    api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin, body: { reason: 'Storm warning' } }),
    api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin2, body: { reason: 'Storm warning' } }),
  ]);
  const statuses = results.map((r) => r.value?.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM refunds WHERE booking_kind = 'bus' AND booking_id = $1", [paid.id])).rows[0].n, 1, 'refunded once');
});

test('a customer holding seats while the trip is being cancelled: afterwards no active booking is left on it', async () => {
  const t = await busTrip();
  const people = await users(5);
  const results = await Promise.allSettled([
    api('POST', `/api/admin/bus/trips/${t.id}/cancel`, { as: admin, body: { reason: 'Route closed' } }),
    ...people.map((p, i) => api('POST', `/api/bus/trips/${t.id}/holds`, { as: p, body: { seats: [`${(i % 3) + 1}${'ABCD'[i % 4]}`] }, key: randomUUID() })),
  ]);
  assert.equal(results[0].value.status, 200);
  const active = (await pool.query("SELECT count(*)::int AS n FROM bus_bookings WHERE trip_id = $1 AND status IN ('held', 'confirmed')", [t.id])).rows[0].n;
  assert.equal(active, 0, 'every hold that got in first was cancelled; every later one was refused');
});
