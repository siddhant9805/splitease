// Load test for the heaviest read routes. Run the server in one terminal, then in another: npm run loadtest
// It creates its own test user and group, so your real data is not touched. Nothing secret is printed.
import autocannon from 'autocannon';

const BASE = process.env.BASE_URL || 'http://localhost:5000';
const DURATION = Number(process.env.DURATION) || 10; // seconds per route
const CONNECTIONS = Number(process.env.CONNECTIONS) || 20;
const EXPENSES = Number(process.env.EXPENSES) || 30;

async function call(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function setup() {
  const stamp = Date.now();
  const password = `Lt-${stamp}-Aa1!`;
  const user = await call('POST', '/auth/register', null, {
    name: 'Load Test', email: `loadtest-${stamp}@test.local`, password,
  });
  const friend = await call('POST', '/auth/register', null, {
    name: 'Load Friend', email: `loadfriend-${stamp}@test.local`, password,
  });
  const token = user.token;
  const group = await call('POST', '/groups', token, { name: `Load test ${stamp}`, type: 'other' });
  const groupId = group.group.id;
  await call('POST', `/groups/${groupId}/members`, token, { email: friend.user.email });
  for (let i = 0; i < EXPENSES; i++) {
    await call('POST', `/groups/${groupId}/expenses`, token, {
      title: `Expense ${i + 1}`, amountPaise: 10000 + i * 100, splitType: 'equal', category: 'food',
      payers: [{ userId: user.user.id, paidPaise: 10000 + i * 100 }],
      participants: [user.user.id, friend.user.id],
    });
  }
  return { token, groupId };
}

function run(title, url, token) {
  return autocannon({
    url, connections: CONNECTIONS, duration: DURATION,
    headers: { authorization: `Bearer ${token}`, 'accept-encoding': 'gzip' },
  }).then((r) => ({
    route: title,
    reqPerSec: Math.round(r.requests.average),
    p50: r.latency.p50,
    p97: r.latency.p97_5,
    p99: r.latency.p99,
    errors: r.errors + r.timeouts + r.non2xx,
    mbPerSec: (r.throughput.average / 1e6).toFixed(2),
  }));
}

console.log(`Server: ${BASE}`);
console.log(`Setting up a test group with ${EXPENSES} expenses...`);
const { token, groupId } = await setup();

const routes = [
  ['balances', `/groups/${groupId}/balances`],
  ['simplified-debts', `/groups/${groupId}/simplified-debts`],
  ['expenses', `/groups/${groupId}/expenses?limit=8`],
  ['reports/summary', `/groups/${groupId}/reports/summary`],
];

const results = [];
for (const [title, path] of routes) {
  console.log(`Testing ${title} for ${DURATION}s with ${CONNECTIONS} connections...`);
  results.push(await run(title, `${BASE}${path}`, token));
}

console.log('\nResults (latency in ms, lower is better):');
console.table(results);
if (results.some((r) => r.errors > 0)) console.log('Some requests failed. Treat these numbers with care.');
process.exit(0);