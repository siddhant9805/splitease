import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import pool from '../db/pool.js';

let server;
let base;
const run = Date.now();
let A; let B; let C; let D; // { token, id, email }
let groupId;

async function call(token, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function makeUser(label) {
  const email = `membercache-${label}-${run}@test.local`;
  const { status, data } = await call(null, 'POST', '/auth/register', {
    name: `Cache ${label}`,
    email,
    password: 'Cache#Test2026',
  });
  assert.equal(status, 201, `register ${label} failed: ${JSON.stringify(data)}`);
  return { token: data.token, id: data.user.id, email };
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
  A = await makeUser('a');
  B = await makeUser('b');
  C = await makeUser('c');
  D = await makeUser('d');
  const g = await call(A.token, 'POST', '/groups', { name: `Member cache ${run}`, type: 'other' });
  groupId = g.data.group.id;
  assert.equal((await call(A.token, 'POST', `/groups/${groupId}/members`, { email: B.email })).status, 201);
});

after(async () => {
  server.close();
  await pool.end();
});

test('role changes and removal take effect immediately, not after the cache timeout', async () => {
  const balances = () => call(B.token, 'GET', `/groups/${groupId}/balances`);
  const addAsB = (user) => call(B.token, 'POST', `/groups/${groupId}/members`, { email: user.email });

  // B is a regular member. These two calls fill the cache.
  assert.equal((await balances()).status, 200);
  assert.equal((await addAsB(C)).status, 403);

  // Promoted: the very next call must see the new role.
  assert.equal((await call(A.token, 'PATCH', `/groups/${groupId}/members/${B.id}`, { role: 'admin' })).status, 200);
  assert.equal((await addAsB(C)).status, 201);

  // Demoted again: the admin right must be gone at once.
  assert.equal((await call(A.token, 'PATCH', `/groups/${groupId}/members/${B.id}`, { role: 'member' })).status, 200);
  assert.equal((await addAsB(D)).status, 403);

  // Removed: no access at all, right away.
  assert.equal((await balances()).status, 200);
  assert.equal((await call(A.token, 'DELETE', `/groups/${groupId}/members/${B.id}`)).status, 200);
  assert.equal((await balances()).status, 403);
});