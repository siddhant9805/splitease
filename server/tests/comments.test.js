import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import pool from '../db/pool.js';

let server;
let base;
const run = Date.now();
let A; let B; let C; let E; let OUT; // { token, id }. A = admin, B = expense creator, C/E = members, OUT = outsider
let groupId;
let expenseId;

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
    name: `Comments ${label}`,
    email: `comments-${label}-${run}@test.local`,
    password: 'Passw0rd!123x',
  });
  assert.equal(status, 201, `register ${label} failed`);
  return { token: data.token, id: data.user.id };
}

async function addExpense(token, creator, title) {
  const r = await call(token, 'POST', `/groups/${groupId}/expenses`, {
    title,
    amountPaise: 10000,
    splitType: 'equal',
    payers: [{ userId: creator.id, paidPaise: 10000 }],
    participants: [A.id, B.id],
  });
  assert.equal(r.status, 201, `create expense ${title} failed`);
  return r.data.expense.id;
}

const ex = (id = expenseId) => `/groups/${groupId}/expenses/${id}`;
const getExpense = async () => (await call(A.token, 'GET', ex())).data.expense;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;

  A = await makeUser('a');
  B = await makeUser('b');
  C = await makeUser('c');
  E = await makeUser('e');
  OUT = await makeUser('out');

  const g = await call(A.token, 'POST', '/groups', { name: `Comments ${run}`, type: 'other' });
  groupId = g.data.group.id;
  for (const label of ['b', 'c', 'e']) {
    await call(A.token, 'POST', `/groups/${groupId}/members`, { email: `comments-${label}-${run}@test.local` });
  }
  expenseId = await addExpense(B.token, B, 'Dinner');
});

after(async () => {
  server.close();
  await pool.end();
});

test('a member can comment and the comment shows up with the author name', async () => {
  const r = await call(C.token, 'POST', `${ex()}/comments`, { body: 'Was this really 100?' });
  assert.equal(r.status, 201);
  assert.equal(r.data.comment.userId, C.id);
  assert.ok(r.data.comment.name);

  const list = await call(A.token, 'GET', `${ex()}/comments`);
  assert.equal(list.status, 200);
  assert.equal(list.data.comments.length, 1);
  assert.equal(list.data.comments[0].body, 'Was this really 100?');
});

test('empty and too long comments are rejected', async () => {
  assert.equal((await call(C.token, 'POST', `${ex()}/comments`, { body: '   ' })).status, 400);
  assert.equal((await call(C.token, 'POST', `${ex()}/comments`, { body: 'x'.repeat(501) })).status, 400);
  assert.equal((await call(C.token, 'POST', `${ex()}/comments`, { body: 'x'.repeat(500) })).status, 201);
});

test('someone outside the group cannot read or write comments', async () => {
  assert.equal((await call(OUT.token, 'GET', `${ex()}/comments`)).status, 403);
  assert.equal((await call(OUT.token, 'POST', `${ex()}/comments`, { body: 'hi' })).status, 403);
  assert.equal((await call(OUT.token, 'POST', `${ex()}/dispute`, {})).status, 403);
});

test('an unknown expense returns 404', async () => {
  assert.equal((await call(C.token, 'GET', `${ex(99999999)}/comments`)).status, 404);
  assert.equal((await call(C.token, 'POST', `${ex(99999999)}/comments`, { body: 'hi' })).status, 404);
  assert.equal((await call(C.token, 'POST', `${ex(99999999)}/dispute`, {})).status, 404);
});

test('only the author or an admin can delete a comment', async () => {
  const mine = await call(C.token, 'POST', `${ex()}/comments`, { body: 'to delete' });
  const id = mine.data.comment.id;

  assert.equal((await call(E.token, 'DELETE', `${ex()}/comments/${id}`)).status, 403);
  assert.equal((await call(C.token, 'DELETE', `${ex()}/comments/${id}`)).status, 200);
  assert.equal((await call(C.token, 'DELETE', `${ex()}/comments/${id}`)).status, 404);

  const list = await call(A.token, 'GET', `${ex()}/comments`);
  assert.ok(!list.data.comments.some((c) => c.id === id));

  const other = await call(E.token, 'POST', `${ex()}/comments`, { body: 'admin removes this' });
  assert.equal((await call(A.token, 'DELETE', `${ex()}/comments/${other.data.comment.id}`)).status, 200);
});

test('a member can dispute an expense, and a second dispute returns 409', async () => {
  const r = await call(C.token, 'POST', `${ex()}/dispute`, { reason: 'Amount looks wrong' });
  assert.equal(r.status, 200);

  const expense = await getExpense();
  assert.equal(expense.disputedBy, C.id);
  assert.equal(expense.disputedReason, 'Amount looks wrong');
  assert.ok(expense.disputedAt);

  assert.equal((await call(E.token, 'POST', `${ex()}/dispute`, {})).status, 409);
  assert.equal((await getExpense()).disputedBy, C.id);
});

test('a dispute does not change balances or the expense version', async () => {
  const before = await call(A.token, 'GET', `/groups/${groupId}/balances`);
  const versionBefore = (await getExpense()).version;
  await call(A.token, 'DELETE', `${ex()}/dispute`);
  await call(E.token, 'POST', `${ex()}/dispute`, { reason: 'checking' });
  const after = await call(A.token, 'GET', `/groups/${groupId}/balances`);
  assert.deepEqual(after.data.balances, before.data.balances);
  assert.equal((await getExpense()).version, versionBefore);
});

test('a member who is not the flagger, creator or admin cannot resolve', async () => {
  // E raised it above, so C is a plain member here.
  const r = await call(C.token, 'DELETE', `${ex()}/dispute`);
  assert.equal(r.status, 403);
  assert.equal((await getExpense()).disputedBy, E.id);
});

test('the flagger, the expense creator and an admin can each resolve', async () => {
  assert.equal((await call(E.token, 'DELETE', `${ex()}/dispute`)).status, 200); // flagger
  assert.equal((await getExpense()).disputedBy, null);

  await call(C.token, 'POST', `${ex()}/dispute`, {});
  assert.equal((await call(B.token, 'DELETE', `${ex()}/dispute`)).status, 200); // creator

  await call(C.token, 'POST', `${ex()}/dispute`, {});
  assert.equal((await call(A.token, 'DELETE', `${ex()}/dispute`)).status, 200); // admin
});

test('resolving an expense that is not disputed returns 409', async () => {
  const r = await call(A.token, 'DELETE', `${ex()}/dispute`);
  assert.equal(r.status, 409);
});

test('comments and disputes are written to the activity log with the expense title', async () => {
  const { data } = await call(A.token, 'GET', `/groups/${groupId}/activity?limit=100`);
  for (const action of ['comment_added', 'comment_deleted', 'expense_disputed', 'dispute_resolved']) {
    const entry = data.activity.find((a) => a.action === action);
    assert.ok(entry, `${action} missing`);
    assert.equal(entry.details.title, 'Dinner');
  }
  const disputed = data.activity.find((a) => a.action === 'expense_disputed');
  assert.ok('reason' in disputed.details);
});

test('a deleted expense cannot be commented on or disputed', async () => {
  const id = await addExpense(B.token, B, 'Taxi');
  assert.equal((await call(B.token, 'DELETE', ex(id))).status, 200);
  assert.equal((await call(C.token, 'POST', `${ex(id)}/comments`, { body: 'hi' })).status, 404);
  assert.equal((await call(C.token, 'POST', `${ex(id)}/dispute`, {})).status, 404);
});