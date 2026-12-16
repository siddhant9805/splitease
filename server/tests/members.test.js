import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import pool from '../db/pool.js';

let server;
let base;
const run = Date.now();
let A; let B; let C; // { token, id }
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
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function makeUser(label) {
  const { status, data } = await call(null, 'POST', '/auth/register', {
    name: `Member ${label}`,
    email: `members-${label}-${run}@test.local`,
    password: 'Passw0rd!123x',
  });
  assert.equal(status, 201, `register ${label} failed`);
  return { token: data.token, id: data.user.id };
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;

  A = await makeUser('a');
  B = await makeUser('b');
  C = await makeUser('c');

  const g = await call(A.token, 'POST', '/groups', { name: `Roles ${run}`, type: 'other' });
  groupId = g.data.group.id;
  await call(A.token, 'POST', `/groups/${groupId}/members`, { email: `members-b-${run}@test.local` });
  await call(A.token, 'POST', `/groups/${groupId}/members`, { email: `members-c-${run}@test.local` });
});

after(async () => {
  server.close();
  await pool.end();
});

const roleOf = async (userId) => {
  const { data } = await call(A.token, 'GET', `/groups/${groupId}`);
  return data.members.find((m) => m.id === userId)?.role;
};

test('a regular member cannot change roles', async () => {
  const r = await call(B.token, 'PATCH', `/groups/${groupId}/members/${C.id}`, { role: 'admin' });
  assert.equal(r.status, 403);
});

test('invalid role is rejected', async () => {
  const r = await call(A.token, 'PATCH', `/groups/${groupId}/members/${B.id}`, { role: 'boss' });
  assert.equal(r.status, 400);
});

test('changing the role of someone outside the group returns 404', async () => {
  const outsider = await makeUser('outsider');
  const r = await call(A.token, 'PATCH', `/groups/${groupId}/members/${outsider.id}`, { role: 'admin' });
  assert.equal(r.status, 404);
});

test('admin can promote a member and the change shows in the member list', async () => {
  const r = await call(A.token, 'PATCH', `/groups/${groupId}/members/${B.id}`, { role: 'admin' });
  assert.equal(r.status, 200);
  assert.equal(await roleOf(B.id), 'admin');
});

test('the role change is written to the activity log with the member name', async () => {
  const { data } = await call(A.token, 'GET', `/groups/${groupId}/activity`);
  const entry = data.activity.find((a) => a.action === 'role_changed');
  assert.ok(entry);
  assert.equal(entry.details.role, 'admin');
  assert.ok(entry.details.name);
});

test('admin can demote another admin when a second admin exists', async () => {
  const r = await call(A.token, 'PATCH', `/groups/${groupId}/members/${B.id}`, { role: 'member' });
  assert.equal(r.status, 200);
  assert.equal(await roleOf(B.id), 'member');
});

test('the only admin cannot demote themselves', async () => {
  const r = await call(A.token, 'PATCH', `/groups/${groupId}/members/${A.id}`, { role: 'member' });
  assert.equal(r.status, 409);
  assert.equal(await roleOf(A.id), 'admin');
});

test('a regular member cannot remove others', async () => {
  const r = await call(B.token, 'DELETE', `/groups/${groupId}/members/${C.id}`);
  assert.equal(r.status, 403);
});

test('a member with a balance cannot be removed', async () => {
  // A pays 100.00 and splits it between A and B, so B owes 50.00.
  const e = await call(A.token, 'POST', `/groups/${groupId}/expenses`, {
    title: 'Dinner',
    amountPaise: 10000,
    splitType: 'equal',
    payers: [{ userId: A.id, paidPaise: 10000 }],
    participants: [A.id, B.id],
  });
  assert.equal(e.status, 201);
  const r = await call(A.token, 'DELETE', `/groups/${groupId}/members/${B.id}`);
  assert.equal(r.status, 409);
});

test('admin can remove a settled member and the name is logged', async () => {
  const r = await call(A.token, 'DELETE', `/groups/${groupId}/members/${C.id}`);
  assert.equal(r.status, 200);
  const { data } = await call(A.token, 'GET', `/groups/${groupId}`);
  assert.ok(!data.members.some((m) => m.id === C.id));
  const log = await call(A.token, 'GET', `/groups/${groupId}/activity`);
  const entry = log.data.activity.find((a) => a.action === 'member_removed');
  assert.ok(entry);
  assert.ok(entry.details.name);
});