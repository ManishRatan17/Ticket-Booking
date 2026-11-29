// Admin → Overview (GET /api/admin/overview): admins only, and the counts are real. Requires Docker.
// The counting is checked inside one REPEATABLE READ transaction that is rolled back: other test files
// running at the same time can't change what this test sees, and it leaves nothing behind.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { closeConnections } from '../src/config/connections.js';
import { getOverview } from '../src/modules/admin/admin.overview.js';
import { createSignedInUsers } from '../test-support/users.js';
import { holdWhileCreatingAdmins } from '../test-support/admin-lock.js';

const RUN = `test-overview-${randomUUID().slice(0, 8)}`;
let server, baseUrl, admin, ann, releaseAdminsLock;

before(async () => {
  await runMigrations({ log: () => {} });
  server = createApp().listen(0);
  baseUrl = `http://localhost:${server.address().port}`;
  releaseAdminsLock = await holdWhileCreatingAdmins();
  [admin] = await createSignedInUsers(1, { prefix: `${RUN}-admin`, role: 'admin' });
  [ann] = await createSignedInUsers(1, { prefix: `${RUN}-ann` });
});

after(async () => {
  try {
    await pool.query("UPDATE users SET role = 'user' WHERE email LIKE $1", [`${RUN}%`]);
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`${RUN}%`]);
  } finally {
    await releaseAdminsLock?.();
    server.close();
    await closeConnections();
  }
});

async function api(path, as) {
  const res = await fetch(`${baseUrl}${path}`, { headers: as ? { Cookie: as.cookie } : {} });
  return { status: res.status, body: await res.json().catch(() => null) };
}

test('the overview is for admins only: signed out → 401, a customer → 403, an admin → every count as a number', async () => {
  assert.equal((await api('/api/admin/overview')).status, 401);
  assert.equal((await api('/api/admin/overview', ann)).status, 403);
  const res = await api('/api/admin/overview', admin);
  assert.equal(res.status, 200);
  const o = res.body.overview;
  for (const n of [o.sales.open, o.sales.upcoming, o.trips.bus, o.trips.train, o.today.orders, o.today.bus, o.today.train, o.today.total, o.toDo.refunds, o.toDo.support, o.toDo.restrictions]) {
    assert.ok(Number.isInteger(n) && n >= 0, `a count, got ${n}`);
  }
  assert.equal(o.today.total, o.today.orders + o.today.bus + o.today.train);
});

test('the counts are real: a new upcoming bus trip and train, an open request; departed or cancelled trips do not count', async () => {
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const before = await getOverview(db);
    const soon = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
    const busTrip = `INSERT INTO bus_trips (operator, bus_number, origin, destination, departs_at, arrives_at, fare_paise, seat_labels, cancelled_at)
                     VALUES ('${RUN}', 'X1', 'Pune', 'Goa', $1, $2, 100, '{1A}', $3)`;
    await db.query(busTrip, [soon(24), soon(30), null]); // upcoming: counts
    await db.query(busTrip, [soon(-5), soon(-1), null]); // departed: doesn't
    await db.query(busTrip, [soon(24), soon(30), new Date().toISOString()]); // cancelled: doesn't
    await db.query(`INSERT INTO train_trips (train_number, train_name, origin, destination, departs_at, arrives_at) VALUES ('12123', '${RUN}', 'Pune', 'Goa', $1, $2)`, [soon(24), soon(27)]);
    await db.query("INSERT INTO support_requests (user_id, kind) VALUES ($1, 'question')", [ann.id]);
    const after = await getOverview(db);
    assert.equal(after.trips.bus, before.trips.bus + 1, 'only the upcoming bus trip counts');
    assert.equal(after.trips.train, before.trips.train + 1);
    assert.equal(after.toDo.support, before.toDo.support + 1);
  } finally {
    await db.query('ROLLBACK');
    db.release();
  }
});
