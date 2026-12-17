import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import pool from '../db/pool.js';

let server;
let base;
const run = Date.now();
let A; let B; // { token, id, email }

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
  const email = `groupdelete-${label}-${run}@test.local`;
  const { status, data } = await call(null, 'POST', '/auth/register', {
    name: `Delete ${label}`,
    email,
    password: 'Delete#Test2026',
  });
  assert.equal(status, 201, `register ${label} failed: ${JSON.stringify(data)}`);
  return { token: data.token, id: data.user.id, email };
}

async function makeGroup(name) {
  const g = await call(A.token, 'POST', '/groups', { name, type: 'other' });
  assert.equal(g.status, 201);
  const id = g.data.group.id;
  assert.equal((await call(A.token, 'POST', `/groups/${id}/members`, { email: B.email })).status, 201);
  return id;
}

const expense = (payer, participants, amountPaise = 10000) => ({
  title: 'Snacks',
  amountPaise,
  splitType: 'equal',
  payers: [{ userId: payer.id, paidPaise: amountPaise }],
  participants: participants.map((p) => p.id),
});

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
  A = await makeUser('a');
  B = await makeUser('b');
});

after(async () => {
  server.close();
  await pool.end();
});

test('only an admin can delete, and the exact group name is required', async () => {
  const name = `Delete rules ${run}`;
  const id = await makeGroup(name);

  assert.equal((await call(B.token, 'DELETE', `/groups/${id}`, { confirmName: name })).status, 403);
  assert.equal((await call(A.token, 'DELETE', `/groups/${id}`, {})).status, 400);
  assert.equal((await call(A.token, 'DELETE', `/groups/${id}`, { confirmName: 'wrong name' })).status, 400);
  assert.equal((await call(null, 'DELETE', `/groups/${id}`, { confirmName: name })).status, 401);

  // The group is still there after all the refused attempts.
  assert.equal((await call(A.token, 'GET', `/groups/${id}`)).status, 200);
});

test('a group with money still owed cannot be deleted', async () => {
  const name = `Delete owed ${run}`;
  const id = await makeGroup(name);
  assert.equal((await call(A.token, 'POST', `/groups/${id}/expenses`, expense(A, [A, B]))).status, 201);

  const r = await call(A.token, 'DELETE', `/groups/${id}`, { confirmName: name });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /owe/i);
  assert.equal((await call(A.token, 'GET', `/groups/${id}`)).status, 200);
});

test('an admin can delete a settled group and everything in it disappears', async () => {
  const name = `Delete ok ${run}`;
  const id = await makeGroup(name);
  // A pays for A only, so nobody owes anything.
  const created = await call(A.token, 'POST', `/groups/${id}/expenses`, expense(A, [A]));
  assert.equal(created.status, 201);

  // Warm the membership cache for B, to prove it is cleared by the deletion.
  assert.equal((await call(B.token, 'GET', `/groups/${id}/balances`)).status, 200);

  const r = await call(A.token, 'DELETE', `/groups/${id}`, { confirmName: `  ${name}  ` });
  assert.equal(r.status, 200, JSON.stringify(r.data));

  // Nobody can open it any more, and it is gone from both lists.
  assert.equal((await call(A.token, 'GET', `/groups/${id}`)).status, 403);
  assert.equal((await call(B.token, 'GET', `/groups/${id}/balances`)).status, 403);
  for (const user of [A, B]) {
    const list = await call(user.token, 'GET', '/groups');
    assert.ok(!list.data.groups.some((g) => g.id === id));
  }

  // The database rows are really gone (cascade), not just hidden.
  for (const table of ['groups', 'group_members', 'expenses', 'activity_log']) {
    const column = table === 'groups' ? 'id' : 'group_id';
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM ${table} WHERE ${column} = $1`, [id]);
    assert.equal(rows[0].n, 0, `${table} still has rows`);
  }
});