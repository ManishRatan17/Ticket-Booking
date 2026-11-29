// The highest fare per ticket (lib/fareLimits.js): events ₹1,00,000, buses and trains ₹10,000 (flights
// ₹50,000 and movies ₹10,000 wait until they can be booked). Checked twice: the API refuses a bigger fare
// with a clear message, and the database refuses to store one (migration 022). Requires Docker.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { closeConnections } from '../src/config/connections.js';
import { createSignedInUsers } from '../test-support/users.js';
import { holdWhileCreatingAdmins } from '../test-support/admin-lock.js';
import { FARE_LIMITS_PAISE, maxFareMessage, rupees } from '../src/lib/fareLimits.js';

const RUN = `test-fares-${randomUUID().slice(0, 8)}`;
let server, baseUrl, admin, releaseAdminsLock;
let n = 0;
const eventIds = [];

before(async () => {
  await runMigrations({ log: () => {} });
  server = createApp().listen(0);
  baseUrl = `http://localhost:${server.address().port}`;
  releaseAdminsLock = await holdWhileCreatingAdmins();
  [admin] = await createSignedInUsers(1, { prefix: `${RUN}-admin`, role: 'admin' });
});

after(async () => {
  try {
    if (eventIds.length) await pool.query('DELETE FROM events WHERE id = ANY($1)', [eventIds]);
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

async function api(method, path, body) {
  const res = await fetch(`${baseUrl}${path}`, { method, headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const inDays = (d, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();
// the validation problem for one field ("body.farePaise" …), if any
const problem = (res, field) => res.body?.error?.details?.find((d) => d.field === field);

const addBus = (farePaise) =>
  api('POST', '/api/admin/bus/trips', { operator: `${RUN} Travels ${++n}`, busNumber: 'MH12 AB 1', from: `Pune ${RUN}-${n}`, to: `Goa ${RUN}-${n}`, departsAt: inDays(3), arrivesAt: inDays(3, 8), farePaise, rows: 2, seatColumns: 'AB' });
const addTrain = (farePaise) =>
  api('POST', '/api/admin/train/trips', {
    trainNumber: '12123',
    trainName: `${RUN} Queen ${++n}`,
    from: `Mumbai ${RUN}-${n}`,
    to: `Pune ${RUN}-${n}`,
    departsAt: inDays(4),
    arrivesAt: inDays(4, 3),
    classes: [{ code: 'SL', farePaise: 75_000, coaches: 1, berthsPerCoach: 4 }, { code: '1A', farePaise, coaches: 1, berthsPerCoach: 2 }],
  });
async function addEvent(pricePaise) {
  const res = await api('POST', '/api/admin/events', { name: `${RUN} Concert ${++n}`, totalTickets: 10, saleStartsAt: inDays(2), pricePaise });
  if (res.body?.event?.id) eventIds.push(res.body.event.id);
  return res;
}

test('the limits: events ₹1,00,000; flights ₹50,000; movies, trains and buses ₹10,000', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(FARE_LIMITS_PAISE).map(([k, p]) => [k, rupees(p)])),
    { event: '₹1,00,000', flight: '₹50,000', movie: '₹10,000', train: '₹10,000', bus: '₹10,000' },
  );
  assert.equal(maxFareMessage('train'), 'A fare can be at most ₹10,000 per berth');
});

test('a bus: exactly ₹10,000 is fine; one paisa more → 400 with the message on farePaise', async () => {
  assert.equal((await addBus(FARE_LIMITS_PAISE.bus)).status, 201);
  const res = await addBus(FARE_LIMITS_PAISE.bus + 1);
  assert.equal(res.status, 400);
  assert.equal(problem(res, 'body.farePaise')?.message, 'A fare can be at most ₹10,000 per seat');
});

test('a train: every class at most ₹10,000 (it used to allow ₹50,000); the class that is too dear is named', async () => {
  assert.equal((await addTrain(FARE_LIMITS_PAISE.train)).status, 201);
  for (const fare of [FARE_LIMITS_PAISE.train + 1, 5_000_000]) {
    const res = await addTrain(fare);
    assert.equal(res.status, 400, `₹${fare / 100} was accepted`);
    assert.equal(problem(res, 'body.classes.1.farePaise')?.message, 'A fare can be at most ₹10,000 per berth');
  }
});

test('an event: ₹1,00,000 is fine; more → 400, when creating it and when changing its price', async () => {
  const ok = await addEvent(FARE_LIMITS_PAISE.event);
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const tooDear = await addEvent(FARE_LIMITS_PAISE.event + 1);
  assert.equal(tooDear.status, 400);
  assert.equal(problem(tooDear, 'body.pricePaise')?.message, 'A fare can be at most ₹1,00,000 per ticket');
  const edit = await api('PATCH', `/api/admin/events/${ok.body.event.id}`, { pricePaise: FARE_LIMITS_PAISE.event + 1 });
  assert.equal(edit.status, 400);
  assert.ok(problem(edit, 'body.pricePaise'));
});

test('the database refuses a bigger fare too, even written by hand (check_violation 23514)', async () => {
  const bus = (await addBus(50_000)).body.trip;
  const train = (await addTrain(50_000)).body.trip;
  const event = (await addEvent(50_000)).body.event;
  const tries = [
    ['UPDATE bus_trips SET fare_paise = $2 WHERE id = $1', bus.id, FARE_LIMITS_PAISE.bus + 1],
    ['UPDATE train_trip_classes SET fare_paise = $2 WHERE trip_id = $1', train.id, FARE_LIMITS_PAISE.train + 1],
    ['UPDATE events SET price_paise = $2 WHERE id = $1', event.id, FARE_LIMITS_PAISE.event + 1],
  ];
  for (const [sql, id, fare] of tries) {
    await assert.rejects(pool.query(sql, [id, fare]), (err) => err.code === '23514', sql);
    await pool.query(sql, [id, fare - 1]); // exactly the limit is allowed
  }
});

test("the database's numbers are the same as the list in lib/fareLimits.js", async () => {
  const { rows } = await pool.query(
    "SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname IN ('events_price_paise_max', 'bus_trips_fare_paise_max', 'train_trip_classes_fare_paise_max')",
  );
  const inDb = Object.fromEntries(rows.map((r) => [r.conname, Number(r.def.match(/<= (\d+)/)[1])]));
  assert.deepEqual(inDb, {
    events_price_paise_max: FARE_LIMITS_PAISE.event,
    bus_trips_fare_paise_max: FARE_LIMITS_PAISE.bus,
    train_trip_classes_fare_paise_max: FARE_LIMITS_PAISE.train,
  });
});
