import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import pool from '../db/pool.js';

let server, base;
const run = Date.now();
const users = {};

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function makeUser(key) {
  const email = `${key}${run}@test.com`;
  const r = await api('POST', '/auth/register', {
    body: { name: `User ${key}`, email, password: 'Passw0rd!123x' },
  });
  users[key] = { email, token: r.data.token, id: r.data.user.id };
}

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://localhost:${server.address().port}`;
  await makeUser('a');
  await makeUser('b');
  await makeUser('c');
});

after(async () => {
  server.close();
  await pool.end();
});

let G; // group id

test('auth: galat password 401, bina token 401', async () => {
  const bad = await api('POST', '/auth/login', { body: { email: users.a.email, password: 'wrongpass' } });
  assert.equal(bad.status, 401);
  const none = await api('GET', '/groups');
  assert.equal(none.status, 401);
});

test('group: banao, member add, non-member 403', async () => {
  const g = await api('POST', '/groups', { token: users.a.token, body: { name: 'Auto Test', type: 'home' } });
  assert.equal(g.status, 201);
  G = g.data.group.id;

  const denied = await api('GET', `/groups/${G}`, { token: users.b.token });
  assert.equal(denied.status, 403);

  const add = await api('POST', `/groups/${G}/members`, { token: users.a.token, body: { email: users.b.email } });
  assert.equal(add.status, 201);

  const ok = await api('GET', `/groups/${G}`, { token: users.b.token });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.members.length, 2);

  const notAdmin = await api('POST', `/groups/${G}/members`, { token: users.b.token, body: { email: users.c.email } });
  assert.equal(notAdmin.status, 403);
});

test('expense: equal split, odd amount rounding', async () => {
  const r = await api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title: 'Chai', amountPaise: 10001, splitType: 'equal',
      payers: [{ userId: users.a.id, paidPaise: 10001 }],
      participants: [users.a.id, users.b.id],
    },
  });
  assert.equal(r.status, 201);
  const total = r.data.expense.splits.reduce((s, x) => s + x.owedPaise, 0);
  assert.equal(total, 10001);
  await api('DELETE', `/groups/${G}/expenses/${r.data.expense.id}`, { token: users.a.token });
});

test('expense: galat totals par 400', async () => {
  const r = await api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title: 'Bad', amountPaise: 50000, splitType: 'exact',
      payers: [{ userId: users.a.id, paidPaise: 50000 }],
      splits: [{ userId: users.a.id, owedPaise: 10000 }, { userId: users.b.id, owedPaise: 40000 - 1 }],
    },
  });
  assert.equal(r.status, 400);
});

let dinnerId, dinnerVersion;

test('expense: Dinner (A ne 90000 diye, equal) aur balances', async () => {
  const r = await api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title: 'Dinner', amountPaise: 90000, splitType: 'equal',
      payers: [{ userId: users.a.id, paidPaise: 90000 }],
      participants: [users.a.id, users.b.id],
    },
  });
  assert.equal(r.status, 201);
  dinnerId = r.data.expense.id;
  dinnerVersion = r.data.expense.version;

  const bal = await api('GET', `/groups/${G}/balances`, { token: users.a.token });
  const net = Object.fromEntries(bal.data.balances.map((b) => [b.userId, b.net]));
  assert.equal(net[users.a.id], 45000);
  assert.equal(net[users.b.id], -45000);

  const debts = await api('GET', `/groups/${G}/simplified-debts`, { token: users.a.token });
  assert.deepEqual(
    debts.data.debts.map(({ from, to, amountPaise }) => ({ from, to, amountPaise })),
    [{ from: users.b.id, to: users.a.id, amountPaise: 45000 }]
  );
});

test('edit: sahi version 200, purana version 409, B ko 403', async () => {
  const body = {
    title: 'Dinner (edited)', amountPaise: 90000, splitType: 'percentage',
    payers: [{ userId: users.a.id, paidPaise: 90000 }],
    percentages: [{ userId: users.a.id, basisPoints: 7000 }, { userId: users.b.id, basisPoints: 3000 }],
  };
  const forbidden = await api('PUT', `/groups/${G}/expenses/${dinnerId}`, {
    token: users.b.token, body: { ...body, version: dinnerVersion },
  });
  assert.equal(forbidden.status, 403);

  const ok = await api('PUT', `/groups/${G}/expenses/${dinnerId}`, {
    token: users.a.token, body: { ...body, version: dinnerVersion },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.expense.version, dinnerVersion + 1);

  const stale = await api('PUT', `/groups/${G}/expenses/${dinnerId}`, {
    token: users.a.token, body: { ...body, version: dinnerVersion },
  });
  assert.equal(stale.status, 409);

  // 70-30: A ne 90000 diye, hissa 63000, net +27000; B hissa 27000, net -27000
  const bal = await api('GET', `/groups/${G}/balances`, { token: users.a.token });
  const net = Object.fromEntries(bal.data.balances.map((b) => [b.userId, b.net]));
  assert.equal(net[users.a.id], 27000);
  assert.equal(net[users.b.id], -27000);
});

let settlementId;

test('settlement: pending se balance nahi badalta', async () => {
  const r = await api('POST', `/groups/${G}/settlements`, {
    token: users.b.token, body: { toUserId: users.a.id, amountPaise: 20000, method: 'upi' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.settlement.status, 'pending');
  settlementId = r.data.settlement.id;

  const bal = await api('GET', `/groups/${G}/balances`, { token: users.a.token });
  const net = Object.fromEntries(bal.data.balances.map((b) => [b.userId, b.net]));
  assert.equal(net[users.a.id], 27000);
});

test('settlement: payer confirm nahi kar sakta (403), receiver kar sakta (200), dobara 409', async () => {
  const p = `/groups/${G}/settlements/${settlementId}/confirm`;
  assert.equal((await api('PATCH', p, { token: users.b.token })).status, 403);
  assert.equal((await api('PATCH', p, { token: users.a.token })).status, 200);
  assert.equal((await api('PATCH', p, { token: users.a.token })).status, 409);

  const bal = await api('GET', `/groups/${G}/balances`, { token: users.a.token });
  const net = Object.fromEntries(bal.data.balances.map((b) => [b.userId, b.net]));
  assert.equal(net[users.a.id], 7000);
  assert.equal(net[users.b.id], -7000);
});

test('settlement: reject se balance nahi badalta', async () => {
  const r = await api('POST', `/groups/${G}/settlements`, {
    token: users.b.token, body: { toUserId: users.a.id, amountPaise: 1000 },
  });
  const rej = await api('PATCH', `/groups/${G}/settlements/${r.data.settlement.id}/reject`, { token: users.a.token });
  assert.equal(rej.status, 200);
  assert.equal(rej.data.settlement.status, 'rejected');

  const bal = await api('GET', `/groups/${G}/balances`, { token: users.a.token });
  const net = Object.fromEntries(bal.data.balances.map((b) => [b.userId, b.net]));
  assert.equal(net[users.a.id], 7000);
});

test('settlement: same Idempotency-Key se duplicate nahi banta', async () => {
  const opts = {
    token: users.b.token,
    body: { toUserId: users.a.id, amountPaise: 500 },
    headers: { 'Idempotency-Key': `key-${run}` },
  };
  const first = await api('POST', `/groups/${G}/settlements`, opts);
  const second = await api('POST', `/groups/${G}/settlements`, opts);
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.data.duplicate, true);
  assert.equal(second.data.settlement.id, first.data.settlement.id);
});

test('settlement: validation (khud ko, galat user, amount 0)', async () => {
  const t = users.b.token;
  assert.equal((await api('POST', `/groups/${G}/settlements`, { token: t, body: { toUserId: users.b.id, amountPaise: 100 } })).status, 400);
  assert.equal((await api('POST', `/groups/${G}/settlements`, { token: t, body: { toUserId: 99999999, amountPaise: 100 } })).status, 400);
  assert.equal((await api('POST', `/groups/${G}/settlements`, { token: t, body: { toUserId: users.a.id, amountPaise: 0 } })).status, 400);
  assert.equal((await api('PATCH', `/groups/${G}/settlements/99999999/confirm`, { token: users.a.token })).status, 404);
});

test('non-member ko settlements aur activity 403', async () => {
  assert.equal((await api('GET', `/groups/${G}/settlements`, { token: users.c.token })).status, 403);
  assert.equal((await api('GET', `/groups/${G}/activity`, { token: users.c.token })).status, 403);
});

test('activity timeline me sab events', async () => {
  const r = await api('GET', `/groups/${G}/activity`, { token: users.a.token });
  assert.equal(r.status, 200);
  const actions = r.data.activity.map((a) => a.action);
  for (const want of [
    'group_created', 'member_added', 'expense_added', 'expense_updated',
    'settlement_created', 'settlement_confirmed', 'settlement_rejected',
  ]) {
    assert.ok(actions.includes(want), `activity me ${want} nahi mila`);
  }
});

test('settlement: second pending payment to the same person is rejected (409)', async () => {
  const first = await api('POST', `/groups/${G}/settlements`, {
    token: users.b.token, body: { toUserId: users.a.id, amountPaise: 100 },
  });
  const second = await api('POST', `/groups/${G}/settlements`, {
    token: users.b.token, body: { toUserId: users.a.id, amountPaise: 100 },
  });
  assert.equal(second.status, 409);
  // Clean up so nothing stays pending.
  if (first.status === 201) {
    await api('PATCH', `/groups/${G}/settlements/${first.data.settlement.id}/reject`, { token: users.a.token });
  }
});

test('leave group: blocked while balance or pending exists', async () => {
  // Balance is non-zero from earlier tests, so B cannot leave.
  const r = await api('DELETE', `/groups/${G}/members/${users.b.id}`, { token: users.b.token });
  assert.equal(r.status, 409);
});
test('settlement: payer can cancel, receiver cannot, then a new one is allowed', async () => {
  // Clear any leftover pending payment first.
  const list = await api('GET', `/groups/${G}/settlements`, { token: users.a.token });
  for (const s of list.data.settlements.filter((x) => x.status === 'pending')) {
    await api('PATCH', `/groups/${G}/settlements/${s.id}/reject`, { token: users.a.token });
  }

  const created = await api('POST', `/groups/${G}/settlements`, {
    token: users.b.token, body: { toUserId: users.a.id, amountPaise: 300 },
  });
  assert.equal(created.status, 201);
  const path = `/groups/${G}/settlements/${created.data.settlement.id}/cancel`;

  assert.equal((await api('PATCH', path, { token: users.a.token })).status, 403);
  assert.equal((await api('PATCH', path, { token: users.b.token })).status, 200);
  assert.equal((await api('PATCH', path, { token: users.b.token })).status, 409);

  const again = await api('POST', `/groups/${G}/settlements`, {
    token: users.b.token, body: { toUserId: users.a.id, amountPaise: 300 },
  });
  assert.equal(again.status, 201);
  await api('PATCH', `/groups/${G}/settlements/${again.data.settlement.id}/cancel`, { token: users.b.token });
});
test('expense: items split with tax shared in proportion', async () => {
  const r = await api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title: 'Restaurant', amountPaise: 100000, splitType: 'items', extraPaise: 10000,
      payers: [{ userId: users.a.id, paidPaise: 100000 }],
      items: [
        { name: 'Pizza', pricePaise: 60000, userIds: [users.a.id, users.b.id] },
        { name: 'Pasta', pricePaise: 30000, userIds: [users.b.id] },
      ],
    },
  });
  assert.equal(r.status, 201);
  const owed = Object.fromEntries(r.data.expense.splits.map((s) => [s.userId, s.owedPaise]));
  // A: 30000 + 3333 share of tax, B: 60000 + 6667. Total must be exact.
  assert.equal(owed[users.a.id] + owed[users.b.id], 100000);
  assert.equal(r.data.expense.items.length, 2);

  const bad = await api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title: 'Bad', amountPaise: 99999, splitType: 'items', extraPaise: 10000,
      payers: [{ userId: users.a.id, paidPaise: 99999 }],
      items: [{ name: 'Pizza', pricePaise: 60000, userIds: [users.a.id] }],
    },
  });
  assert.equal(bad.status, 400);

  await api('DELETE', `/groups/${G}/expenses/${r.data.expense.id}`, { token: users.a.token });
});

test('reports: category and member totals add up', async () => {
  const made = await api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title: 'Report test', amountPaise: 20000, splitType: 'equal', category: 'Food',
      payers: [{ userId: users.a.id, paidPaise: 20000 }],
      participants: [users.a.id, users.b.id],
    },
  });
  assert.equal(made.status, 201);

  const r = await api('GET', `/groups/${G}/reports/summary`, { token: users.a.token });
  assert.equal(r.status, 200);
  const sum = (rows, key) => rows.reduce((s, x) => s + x[key], 0);
  assert.equal(sum(r.data.byCategory, 'totalPaise'), r.data.totalPaise);
  assert.equal(sum(r.data.byMonth, 'totalPaise'), r.data.totalPaise);
  assert.equal(sum(r.data.byMember, 'paidPaise'), r.data.totalPaise);
  assert.equal(sum(r.data.byMember, 'owedPaise'), r.data.totalPaise);
  assert.ok(r.data.byCategory.some((c) => c.category === 'Food'));

  assert.equal((await api('GET', `/groups/${G}/reports/summary`, { token: users.c.token })).status, 403);
  await api('DELETE', `/groups/${G}/expenses/${made.data.expense.id}`, { token: users.a.token });
});
test('expenses: filters, pagination and csv export', async () => {
  const mk = (title, amountPaise, category) => api('POST', `/groups/${G}/expenses`, {
    token: users.a.token,
    body: {
      title, amountPaise, splitType: 'equal', category,
      payers: [{ userId: users.a.id, paidPaise: amountPaise }],
      participants: [users.a.id, users.b.id],
    },
  });
  const one = await mk('Filter Pizza, "special"', 12000, 'Food');
  const two = await mk('=Filter Cab', 30000, 'Travel');
  assert.equal(one.status, 201);
  assert.equal(two.status, 201);

  const byText = await api('GET', `/groups/${G}/expenses?q=filter%20pizza`, { token: users.a.token });
  assert.equal(byText.data.expenses.length, 1);

  const byCat = await api('GET', `/groups/${G}/expenses?category=Travel&minPaise=20000`, { token: users.a.token });
  assert.ok(byCat.data.expenses.every((e) => e.category === 'Travel' && e.amountPaise >= 20000));

  const none = await api('GET', `/groups/${G}/expenses?maxPaise=1`, { token: users.a.token });
  assert.equal(none.data.total, 0);

  const page = await api('GET', `/groups/${G}/expenses?limit=1&offset=0`, { token: users.a.token });
  assert.equal(page.data.expenses.length, 1);
  assert.ok(page.data.total >= 2);

  const sqli = await api('GET', `/groups/${G}/expenses?q=${encodeURIComponent("'; DROP TABLE expenses; --")}`, { token: users.a.token });
  assert.equal(sqli.status, 200);

  const res = await fetch(`${base}/groups/${G}/export?q=filter`, { headers: { Authorization: `Bearer ${users.a.token}` } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const text = await res.text();
  assert.ok(text.includes('"Filter Pizza, ""special"""'));
  assert.ok(text.includes("'=Filter Cab"));

  assert.equal((await api('GET', `/groups/${G}/export`, { token: users.c.token })).status, 403);

  for (const r of [one, two]) await api('DELETE', `/groups/${G}/expenses/${r.data.expense.id}`, { token: users.a.token });
});