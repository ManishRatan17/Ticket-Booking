// Listing trips with any filter missing (lib/tripListing.js): the Trains and Buses pages show the
// upcoming trips before anyone searches. No date → the next 30 days; at most 50, soonest first, with
// `more` when there are more; never departed, never cancelled. Requires Docker.
// Every check filters by a city of its own, so other test files' trips never get in the way.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { closeConnections } from '../src/config/connections.js';
import { MAX_TRIPS_LISTED, UPCOMING_DAYS } from '../src/lib/tripListing.js';

const RUN = `test-list-${randomUUID().slice(0, 8)}`;
let server, baseUrl;
let n = 0;

before(async () => {
  await runMigrations({ log: () => {} });
  server = createApp().listen(0);
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  try {
    await pool.query('DELETE FROM bus_trips WHERE operator LIKE $1', [`${RUN}%`]);
    await pool.query('DELETE FROM train_trips WHERE train_name LIKE $1', [`${RUN}%`]);
  } finally {
    server.close();
    await closeConnections();
  }
});

async function get(path) {
  const res = await fetch(`${baseUrl}${path}`);
  return { status: res.status, body: await res.json() };
}
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const istDate = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const city = (name) => `${name} ${RUN}`;

// a bus trip leaving `inMs` from now (negative = already left); straight into the table: searching is public
async function bus({ from, to, inMs, cancelled = false }) {
  const departs = new Date(Date.now() + inMs);
  const { rows } = await pool.query(
    `INSERT INTO bus_trips (operator, bus_number, origin, destination, departs_at, arrives_at, fare_paise, seat_labels, cancelled_at)
     VALUES ($1, 'MH12 AB 1', $2, $3, $4, $5, 50000, ARRAY['1A','1B'], $6) RETURNING id`,
    [`${RUN} Travels ${++n}`, from, to, departs, new Date(departs.getTime() + 6 * HOUR), cancelled ? new Date() : null],
  );
  return Number(rows[0].id);
}
async function train({ from, to, inMs, classes = ['SL'] }) {
  const departs = new Date(Date.now() + inMs);
  const { rows } = await pool.query(
    `INSERT INTO train_trips (train_number, train_name, origin, destination, departs_at, arrives_at) VALUES ('12123', $1, $2, $3, $4, $5) RETURNING id`,
    [`${RUN} Express ${++n}`, from, to, departs, new Date(departs.getTime() + 3 * HOUR)],
  );
  const id = Number(rows[0].id);
  for (const code of classes) await pool.query(`INSERT INTO train_trip_classes (trip_id, class_code, fare_paise, berth_labels) VALUES ($1, $2, 45000, ARRAY['S1-1','S1-2'])`, [id, code]);
  return id;
}
const ids = (res) => res.body.trips.map((t) => t.id);
const q = (params) => new URLSearchParams(params).toString();

test('no filters at all: 200 with the upcoming trips, soonest first, at most 50', async () => {
  const soon = await bus({ from: city('Pune'), to: city('Goa'), inMs: 10 * 60_000 }); // in 10 minutes: among the very first
  for (const kind of ['bus', 'train']) {
    const res = await get(`/api/${kind}/trips`);
    assert.equal(res.status, 200, kind);
    assert.ok(res.body.trips.length <= MAX_TRIPS_LISTED, kind);
    assert.equal(typeof res.body.more, 'boolean', kind);
    const times = res.body.trips.map((t) => new Date(t.departsAt).getTime());
    assert.deepEqual(times, [...times].sort((a, b) => a - b), `${kind}: soonest first`);
    assert.ok(times.every((t) => t > Date.now() && t < Date.now() + UPCOMING_DAYS * DAY + HOUR), `${kind}: upcoming, within ${UPCOMING_DAYS} days`);
  }
  assert.ok(ids(await get('/api/bus/trips')).includes(soon));
  // empty boxes (?from=&to=&date=) are no filter, not an error
  assert.ok(ids(await get('/api/bus/trips?from=&to=&date=')).includes(soon));
});

test(`only a From: that city's trips of the next ${UPCOMING_DAYS} days; departed, cancelled and later trips left out`, async () => {
  const from = city('Nashik');
  const later = await bus({ from, to: city('Goa'), inMs: 5 * DAY });
  const first = await bus({ from, to: city('Surat'), inMs: 2 * DAY });
  await bus({ from, to: city('Goa'), inMs: -HOUR }); // already left
  await bus({ from, to: city('Goa'), inMs: 3 * DAY, cancelled: true });
  await bus({ from, to: city('Goa'), inMs: (UPCOMING_DAYS + 2) * DAY }); // beyond the window
  const res = await get(`/api/bus/trips?${q({ from: from.toUpperCase() })}`);
  assert.deepEqual([ids(res), res.body.more], [[first, later], false]);
  // …but searching that far day itself finds it
  const farDay = istDate(Date.now() + (UPCOMING_DAYS + 2) * DAY);
  assert.equal((await get(`/api/bus/trips?${q({ from, date: farDay })}`)).body.trips.length, 1);
});

test('only a To, or only a date: each filter works on its own', async () => {
  const to = city('Hampi');
  const a = await bus({ from: city('Pune'), to, inMs: 2 * DAY });
  const b = await bus({ from: city('Mumbai'), to, inMs: 4 * DAY });
  assert.deepEqual(ids(await get(`/api/bus/trips?${q({ to })}`)), [a, b]);
  // a date alone: every trip that day (India), this one among them
  const day = istDate(Date.now() + 2 * DAY);
  const onDay = await get(`/api/bus/trips?${q({ date: day })}`);
  assert.ok(ids(onDay).includes(a));
  assert.ok(onDay.body.trips.every((t) => istDate(new Date(t.departsAt).getTime()) === day), 'all on that day');
});

test(`more than ${MAX_TRIPS_LISTED}: the first ${MAX_TRIPS_LISTED}, soonest first, and more: true`, async () => {
  const from = city('Kolhapur');
  const created = [];
  for (let i = 0; i < MAX_TRIPS_LISTED + 1; i++) created.push(await bus({ from, to: city('Goa'), inMs: DAY + i * HOUR }));
  const res = await get(`/api/bus/trips?${q({ from })}`);
  assert.deepEqual([res.body.trips.length, res.body.more], [MAX_TRIPS_LISTED, true]);
  assert.deepEqual(ids(res), created.slice(0, MAX_TRIPS_LISTED), 'the soonest ones');
});

test('trains: the same rules, and a class on its own filters too', async () => {
  const from = city('Mumbai');
  const sl = await train({ from, to: city('Pune'), inMs: 2 * DAY, classes: ['SL'] });
  const ac = await train({ from, to: city('Nagpur'), inMs: DAY, classes: ['3A', 'SL'] });
  await train({ from, to: city('Pune'), inMs: -HOUR }); // already left
  assert.deepEqual(ids(await get(`/api/train/trips?${q({ from })}`)), [ac, sl]);
  assert.deepEqual(ids(await get(`/api/train/trips?${q({ from, classCode: '3A' })}`)), [ac]);
});

test('the old rules stand when filters are given: from = to, a past date, a 1-letter city → 400', async () => {
  for (const kind of ['bus', 'train']) {
    assert.equal((await get(`/api/${kind}/trips?from=Pune&to=pune`)).status, 400, `${kind}: from = to`);
    const past = await get(`/api/${kind}/trips?${q({ date: istDate(Date.now() - DAY) })}`);
    assert.deepEqual([past.status, past.body.error.details?.[0]?.field], [400, 'query.date'], `${kind}: past date`);
    assert.equal((await get(`/api/${kind}/trips?from=P`)).status, 400, `${kind}: 1 letter`);
  }
});
