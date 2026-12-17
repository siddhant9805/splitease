import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cachedNets, clearNets } from './netsCache.js';

test('two calls at the same time run the query once', async () => {
  let runs = 0;
  const load = async () => { runs++; await new Promise((r) => setTimeout(r, 20)); return [1]; };
  const [a, b] = await Promise.all([cachedNets(901, load), cachedNets(901, load)]);
  assert.deepEqual(a, b);
  assert.equal(runs, 1);
});

test('clearNets forces a fresh run', async () => {
  let runs = 0;
  const load = async () => ++runs;
  assert.equal(await cachedNets(902, load), 1);
  assert.equal(await cachedNets(902, load), 1);
  clearNets(902);
  assert.equal(await cachedNets(902, load), 2);
});

test('a result that was loaded before a write is not kept', async () => {
  let runs = 0;
  const load = async () => { const n = ++runs; await new Promise((r) => setTimeout(r, 20)); return n; };
  const first = cachedNets(903, load);
  clearNets(903); // a write happens while the query is still running
  await first;
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await cachedNets(903, load), 2);
});

test('a failed query is not cached', async () => {
  let runs = 0;
  const load = async () => { runs++; if (runs === 1) throw new Error('db down'); return 'ok'; };
  await assert.rejects(cachedNets(904, load), /db down/);
  assert.equal(await cachedNets(904, load), 'ok');
});