import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import pool from '../db/pool.js';
import { runDueRecurring } from '../utils/runRecurring.js';
import { nextRunDate } from '../utils/recurrence.js';

let server;
let base;
const run = Date.now();
let A; let B; let C; let OUT; // { token, id }. A = admin of both groups
let groupId; let group2Id;
let today; let yesterday;
let rentId;
let savedSecret;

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
    name: `Recurring ${label}`,
    email: `recurring-${label}-${run}@test.local`,
    password: 'Recurring#Test2026',
  });
  assert.equal(status, 201, `register ${label} failed: ${JSON.stringify(data)}`);
  return { token: data.token, id: data.user.id };
}

async function makeGroup(name) {
  const g = await call(A.token, 'POST', '/groups', { name: `${name} ${run}`, type: 'other' });
  for (const label of ['b', 'c']) {
    await call(A.token, 'POST', `/groups/${g.data.group.id}/members`, { email: `recurring-${label}-${run}@test.local` });
  }
  return g.data.group.id;
}

const template = (over = {}) => ({
  title: 'Rent',
  amountPaise: 10000,
  paidBy: A.id,
  participants: [A.id, B.id, C.id],
  frequency: 'monthly',
  startDate: today,
  ...over,
});

const createTemplate = (gid, body) => call(A.token, 'POST', `/groups/${gid}/recurring`, body);
const templates = async (gid) => (await call(A.token, 'GET', `/groups/${gid}/recurring`)).data.recurring;
const expensesTitled = async (gid, title) => {
  const r = await call(A.token, 'GET', `/groups/${gid}/expenses?limit=100`);
  assert.equal(r.status, 200, `list expenses failed: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.expenses.filter((e) => e.title === title);
};

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;

  // The server reads CRON_SECRET on every request, so setting it here is enough for the endpoint test.
  savedSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-secret-for-recurring';

  A = await makeUser('a');
  B = await makeUser('b');
  C = await makeUser('c');
  OUT = await makeUser('out');
  groupId = await makeGroup('Recurring');
  group2Id = await makeGroup('Recurring leavers');

  const d = (await pool.query("SELECT CURRENT_DATE::text AS t, (CURRENT_DATE - 1)::text AS y")).rows[0];
  today = d.t;
  yesterday = d.y;
});

after(async () => {
  if (savedSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = savedSecret;
  server.close();
  await pool.end();
});

test('a member can create a recurring expense', async () => {
  const r = await createTemplate(groupId, template());
  assert.equal(r.status, 201);
  assert.equal(r.data.recurring.nextRunDate, today);
  assert.equal(r.data.recurring.isActive, true);
  assert.deepEqual(r.data.recurring.participants, [A.id, B.id, C.id]);
  rentId = r.data.recurring.id;
});

test('invalid recurring expenses are rejected and outsiders are blocked', async () => {
  assert.equal((await createTemplate(groupId, template({ startDate: yesterday }))).status, 400);
  assert.equal((await createTemplate(groupId, template({ startDate: '2027-02-30' }))).status, 400);
  assert.equal((await createTemplate(groupId, template({ frequency: 'daily' }))).status, 400);
  assert.equal((await createTemplate(groupId, template({ paidBy: OUT.id }))).status, 400);
  assert.equal((await createTemplate(groupId, template({ participants: [A.id, OUT.id] }))).status, 400);
  assert.equal((await call(OUT.token, 'GET', `/groups/${groupId}/recurring`)).status, 403);
  assert.equal((await call(OUT.token, 'POST', `/groups/${groupId}/recurring`, template())).status, 403);
});

test('the runner creates one equal-split expense and moves the date forward', async () => {
  const summary = await runDueRecurring(pool);
  assert.ok(summary.created >= 1);
  assert.equal(summary.failed, 0);

  const list = await expensesTitled(groupId, 'Rent');
  assert.equal(list.length, 1);
  const e = list[0];
  assert.equal(e.amountPaise, 10000);
  assert.equal(e.expenseDate, today);
  assert.deepEqual(e.payers, [{ userId: A.id, paidPaise: 10000 }]);
  assert.equal(e.splits.length, 3);
  assert.deepEqual(e.splits.map((s) => s.owedPaise).sort((x, y) => x - y), [3333, 3333, 3334]);

  const t = (await templates(groupId)).find((x) => x.id === rentId);
  assert.equal(t.nextRunDate, nextRunDate(today, 'monthly', Number(today.slice(8, 10))));
  assert.ok(t.lastRunAt);
});

test('running again the same day does not create a duplicate', async () => {
  await runDueRecurring(pool);
  assert.equal((await expensesTitled(groupId, 'Rent')).length, 1);
});

test('two runners at the same moment still create only one expense', async () => {
  const r = await createTemplate(groupId, template({ title: 'Wifi', amountPaise: 6000 }));
  assert.equal(r.status, 201);
  await Promise.all([runDueRecurring(pool), runDueRecurring(pool)]);
  assert.equal((await expensesTitled(groupId, 'Wifi')).length, 1);
});

test('a member who left is skipped, and a template whose payer left is paused', async () => {
  const gas = await createTemplate(group2Id, template({ title: 'Gas' }));
  const cable = await createTemplate(group2Id, template({ title: 'Cable', paidBy: C.id, participants: [A.id, C.id] }));
  assert.equal(gas.status, 201);
  assert.equal(cable.status, 201);

  assert.equal((await call(A.token, 'DELETE', `/groups/${group2Id}/members/${C.id}`)).status, 200);
  await runDueRecurring(pool);

  const gasExpenses = await expensesTitled(group2Id, 'Gas');
  assert.equal(gasExpenses.length, 1);
  assert.deepEqual(gasExpenses[0].splits.map((s) => s.userId).sort((x, y) => x - y), [A.id, B.id].sort((x, y) => x - y));
  assert.deepEqual(gasExpenses[0].splits.map((s) => s.owedPaise), [5000, 5000]);
  assert.equal((await expensesTitled(group2Id, 'Cable')).length, 0);

  const all = await templates(group2Id);
  assert.equal(all.find((t) => t.title === 'Cable').isActive, false);
  assert.equal(all.find((t) => t.title === 'Gas').isActive, true);

  const log = await call(A.token, 'GET', `/groups/${group2Id}/activity?limit=100`);
  const paused = log.data.activity.find((a) => a.action === 'recurring_paused' && a.details.reason === 'member_left');
  assert.ok(paused);
});

test('a long outage creates at most 3 missed runs, the newest ones', async () => {
  const d = (await pool.query(
    `SELECT CURRENT_DATE::text AS d0, (CURRENT_DATE - 7)::text AS d7, (CURRENT_DATE - 14)::text AS d14,
            (CURRENT_DATE - 70)::text AS d70, EXTRACT(day FROM CURRENT_DATE - 70)::int AS anchor`
  )).rows[0];
  await pool.query(
    `INSERT INTO recurring_expenses
       (group_id, title, amount_paise, paid_by, participants, frequency, anchor_day, next_run_date, created_by)
     VALUES ($1, 'Backlog', 6000, $2, $3::bigint[], 'weekly', $4, $5::date, $2)`,
    [groupId, A.id, [A.id, B.id], d.anchor, d.d70]
  );
  await runDueRecurring(pool);
  const list = await expensesTitled(groupId, 'Backlog');
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((e) => e.expenseDate), [d.d0, d.d7, d.d14]);
});

test('pause, resume and delete follow the permission rules', async () => {
  const path = `/groups/${groupId}/recurring/${rentId}`;
  assert.equal((await call(B.token, 'PATCH', path, { isActive: false })).status, 403);
  assert.equal((await call(A.token, 'PATCH', `/groups/${groupId}/recurring/99999999`, { isActive: false })).status, 404);

  const paused = await call(A.token, 'PATCH', path, { isActive: false });
  assert.equal(paused.status, 200);
  assert.equal(paused.data.isActive, false);

  // Pretend the schedule was paused for 40 days. Resuming must skip the missed runs, not create them.
  await pool.query('UPDATE recurring_expenses SET next_run_date = CURRENT_DATE - 40 WHERE id = $1', [rentId]);
  const resumed = await call(A.token, 'PATCH', path, { isActive: true });
  assert.equal(resumed.status, 200);
  assert.ok(resumed.data.nextRunDate >= today);

  assert.equal((await call(B.token, 'DELETE', path)).status, 403);
  assert.equal((await call(A.token, 'DELETE', path)).status, 200);
  assert.ok(!(await templates(groupId)).some((t) => t.id === rentId));
  // The expense that was already created stays.
  assert.equal((await expensesTitled(groupId, 'Rent')).length, 1);
});

test('the internal runner endpoint needs the secret', async () => {
  const url = `${base}/internal/run-recurring`;
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  assert.equal((await fetch(url, { method: 'POST', headers: { 'x-cron-secret': 'wrong' } })).status, 401);

  const ok = await fetch(url, { method: 'POST', headers: { 'x-cron-secret': 'test-secret-for-recurring' } });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.ok, true);
  assert.equal(typeof body.created, 'number');
});