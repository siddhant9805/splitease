import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import app from '../app.js';
import pool from '../db/pool.js';
import { attachRealtime, emitGroup, kickFromGroup, closeRealtime } from '../utils/realtime.js';

let server;
let base;
const run = Date.now();
let A; let B; let OUT; // { token, id }
let groupId;
const sockets = [];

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
  const { status, data } = await call(null, 'POST', '/auth/register', {
    name: `Realtime ${label}`,
    email: `realtime-${label}-${run}@test.local`,
    password: 'Realtime#Test2026',
  });
  assert.equal(status, 201, `register ${label} failed: ${JSON.stringify(data)}`);
  return { token: data.token, id: data.user.id };
}

function connectSocket(token) {
  const socket = connect(base, { auth: { token }, transports: ['websocket'], reconnection: false });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const join = (socket, id) => new Promise((resolve) => socket.emit('group:join', id, resolve));

// Resolves with the next event, or null if nothing arrives within `ms`.
function nextEvent(socket, ms = 400) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { socket.off('group:event', onEvent); resolve(null); }, ms);
    function onEvent(payload) { clearTimeout(timer); resolve(payload); }
    socket.once('group:event', onEvent);
  });
}

before(async () => {
  server = createServer(app);
  attachRealtime(server);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;

  A = await makeUser('a');
  B = await makeUser('b');
  OUT = await makeUser('out');
  const g = await call(A.token, 'POST', '/groups', { name: `Realtime ${run}`, type: 'other' });
  groupId = g.data.group.id;
  await call(A.token, 'POST', `/groups/${groupId}/members`, { email: `realtime-b-${run}@test.local` });
});

after(async () => {
  for (const s of sockets) s.close();
  await closeRealtime();
  await pool.end();
});

test('a socket without a valid token is rejected', async () => {
  await assert.rejects(connectSocket('not-a-token'), /Login required/);
  await assert.rejects(connectSocket(undefined), /Login required/);
});

test('only active members can join a group room and receive its events', async () => {
  const sa = await connectSocket(A.token);
  const sb = await connectSocket(B.token);
  const so = await connectSocket(OUT.token);

  assert.deepEqual(await join(sa, groupId), { ok: true });
  assert.deepEqual(await join(sb, groupId), { ok: true });
  assert.deepEqual(await join(so, groupId), { ok: false });
  assert.deepEqual(await join(sa, 'abc'), { ok: false });

  const waits = [nextEvent(sa), nextEvent(sb), nextEvent(so)];
  emitGroup(groupId, 'expenses', { expenseId: 1 });
  const [ea, eb, eo] = await Promise.all(waits);
  assert.deepEqual(ea, { groupId, type: 'expenses', expenseId: 1 });
  assert.deepEqual(eb, { groupId, type: 'expenses', expenseId: 1 });
  assert.equal(eo, null);
});

test('real actions send the matching events to the other member', async () => {
  const sb = await connectSocket(B.token);
  assert.deepEqual(await join(sb, groupId), { ok: true });

  // A adds an expense that B takes part in.
  let wait = nextEvent(sb, 3000);
  const created = await call(A.token, 'POST', `/groups/${groupId}/expenses`, {
    title: 'Live dinner',
    amountPaise: 10000,
    splitType: 'equal',
    payers: [{ userId: A.id, paidPaise: 10000 }],
    participants: [A.id, B.id],
  });
  assert.equal(created.status, 201);
  const expenseId = created.data.expense.id;
  let ev = await wait;
  assert.equal(ev.type, 'expenses');
  assert.equal(ev.expenseId, expenseId);

  // A comments on it.
  wait = nextEvent(sb, 3000);
  assert.equal((await call(A.token, 'POST', `/groups/${groupId}/expenses/${expenseId}/comments`, { body: 'hello' })).status, 201);
  assert.equal((await wait)?.type, 'expenses');

  // B pays A back (pending), then cancels it.
  wait = nextEvent(sb, 3000);
  const st = await call(B.token, 'POST', `/groups/${groupId}/settlements`, { toUserId: A.id, amountPaise: 1000, method: 'cash' });
  assert.equal(st.status, 201);
  assert.equal((await wait)?.type, 'settlements');

  wait = nextEvent(sb, 3000);
  assert.equal((await call(B.token, 'PATCH', `/groups/${groupId}/settlements/${st.data.settlement.id}/cancel`)).status, 200);
  assert.equal((await wait)?.type, 'settlements');

  // A changes B's role.
  wait = nextEvent(sb, 3000);
  assert.equal((await call(A.token, 'PATCH', `/groups/${groupId}/members/${B.id}`, { role: 'admin' })).status, 200);
  assert.equal((await wait)?.type, 'members');

  // A deletes the expense again, so B can be removed in the last test.
  wait = nextEvent(sb, 3000);
  assert.equal((await call(A.token, 'DELETE', `/groups/${groupId}/expenses/${expenseId}`)).status, 200);
  assert.equal((await wait)?.type, 'expenses');
});

test('a removed member stops receiving events', async () => {
  const sb = await connectSocket(B.token);
  await join(sb, groupId);
  kickFromGroup(groupId, B.id);
  const wait = nextEvent(sb);
  emitGroup(groupId, 'members');
  assert.equal(await wait, null);
});

test('a member who left the group cannot join the room again', async () => {
  assert.equal((await call(A.token, 'DELETE', `/groups/${groupId}/members/${B.id}`)).status, 200);
  const sb = await connectSocket(B.token);
  assert.deepEqual(await join(sb, groupId), { ok: false });
});