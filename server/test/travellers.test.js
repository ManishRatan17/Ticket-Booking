// Saved travellers (/api/travellers): private to each person, updated by name, at most 20. Requires Docker.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { closeConnections } from '../src/config/connections.js';
import { MAX_SAVED_TRAVELLERS } from '../src/modules/travellers/travellers.js';
import { createSignedInUsers } from '../test-support/users.js';

const RUN = `test-travellers-${randomUUID().slice(0, 8)}`;
let server, baseUrl;
let n = 0;

before(async () => {
  await runMigrations({ log: () => {} });
  server = createApp().listen(0);
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  try {
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`${RUN}%`]); // their travellers go with them (CASCADE)
  } finally {
    server.close();
    await closeConnections();
  }
});

const users = (count) => createSignedInUsers(count, { prefix: `${RUN}-${++n}` });
async function api(method, path, { as, body } = {}) {
  const headers = {};
  if (as) headers.Cookie = as.cookie;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const save = (as, travellers) => api('POST', '/api/travellers', { as, body: { travellers } });
const list = async (as) => (await api('GET', '/api/travellers', { as })).body.travellers;

test('signed out → 401; a new person has none', async () => {
  assert.equal((await api('GET', '/api/travellers')).status, 401);
  assert.equal((await api('POST', '/api/travellers', { body: { travellers: [] } })).status, 401);
  const [ann] = await users(1);
  assert.deepEqual(await list(ann), []);
});

test('save travellers, then they come back most recently used first; saving a name again updates it (any letter case)', async () => {
  const [ann] = await users(1);
  const first = await save(ann, [
    { name: 'Ann Sharma', age: 30, gender: 'female' },
    { name: 'Ravi Sharma', age: 33, gender: 'male' },
  ]);
  assert.equal(first.status, 201);
  assert.deepEqual(first.body.travellers.map((t) => t.name).sort(), ['Ann Sharma', 'Ravi Sharma']);

  await save(ann, [{ name: 'ann sharma', age: 31, gender: 'female' }]); // a birthday
  const mine = await list(ann);
  assert.equal(mine.length, 2, 'updated, not added twice');
  assert.deepEqual([mine[0].name, mine[0].age], ['ann sharma', 31], 'the latest one used comes first, as last written');
});

test('the same rules as a passenger: 2–60 characters, age 1–120, female/male/other; 1–6 at a time', async () => {
  const [ann] = await users(1);
  for (const bad of [
    [{ name: 'A', age: 30, gender: 'female' }],
    [{ name: 'Ann', age: 0, gender: 'female' }],
    [{ name: 'Ann', age: 121, gender: 'female' }],
    [{ name: 'Ann', age: 30, gender: 'robot' }],
    [],
    Array.from({ length: 7 }, (_, i) => ({ name: `Person ${i}`, age: 20, gender: 'male' })),
  ]) {
    assert.equal((await save(ann, bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.deepEqual(await list(ann), [], 'nothing half-saved');
});

test(`at most ${MAX_SAVED_TRAVELLERS} are kept: the least recently used go`, async () => {
  const [ann] = await users(1);
  for (let i = 0; i < 4; i++) {
    await save(ann, Array.from({ length: 6 }, (_, j) => ({ name: `Traveller ${i}-${j}`, age: 20 + j, gender: 'other' })));
  }
  const mine = await list(ann);
  assert.equal(mine.length, MAX_SAVED_TRAVELLERS);
  // 4 batches of 6 = 24: the 4 least recently used (all from the first batch) went; the later batches are all kept
  assert.equal(mine.filter((t) => t.name.startsWith('Traveller 0-')).length, 2)
  for (const batch of [1, 2, 3]) assert.equal(mine.filter((t) => t.name.startsWith(`Traveller ${batch}-`)).length, 6)
});

test('private: nobody sees or deletes another person\'s travellers (404, as if it did not exist)', async () => {
  const [ann, bob] = await users(2);
  const [ravi] = (await save(ann, [{ name: 'Ravi Sharma', age: 33, gender: 'male' }])).body.travellers;
  assert.deepEqual(await list(bob), [], 'Bob sees none of Ann\'s');
  assert.equal((await api('DELETE', `/api/travellers/${ravi.id}`, { as: bob })).status, 404);
  assert.equal((await list(ann)).length, 1, 'still there');
  assert.equal((await api('DELETE', `/api/travellers/${ravi.id}`, { as: ann })).status, 204);
  assert.deepEqual(await list(ann), []);
  assert.equal((await api('DELETE', `/api/travellers/${ravi.id}`, { as: ann })).status, 404, 'already gone');
});
