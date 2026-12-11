import test from 'node:test';
import assert from 'node:assert/strict';
import { equalSplit, sumOf } from './splitCalculator.js';

test('10000 paise 3 logon me', () => {
  const r = equalSplit(10000, [1, 2, 3]);
  assert.deepEqual(r.map((x) => x.owedPaise), [3334, 3333, 3333]);
});

test('ek hi banda', () => {
  assert.deepEqual(equalSplit(500, [7]), [{ userId: 7, owedPaise: 500 }]);
});

test('total hamesha match kare (1000 random cases)', () => {
  for (let i = 0; i < 1000; i++) {
    const total = Math.floor(Math.random() * 1_000_000) + 1;
    const n = Math.floor(Math.random() * 10) + 1;
    const ids = Array.from({ length: n }, (_, k) => k + 1);
    assert.equal(sumOf(equalSplit(total, ids).map((x) => x.owedPaise)), total);
  }
});