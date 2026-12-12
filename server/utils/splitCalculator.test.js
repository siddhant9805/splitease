import test from 'node:test';
import assert from 'node:assert/strict';
import { equalSplit, weightedSplit, itemizedSplit, sumOf } from './splitCalculator.js';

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

test('50-50 percentage', () => {
  const r = weightedSplit(100000, [{ userId: 1, weight: 5000 }, { userId: 3, weight: 5000 }]);
  assert.deepEqual(r.map((x) => x.owedPaise), [50000, 50000]);
});

test('33.33 / 33.33 / 33.34 percent', () => {
  const r = weightedSplit(10000, [
    { userId: 1, weight: 3333 }, { userId: 2, weight: 3333 }, { userId: 3, weight: 3334 },
  ]);
  assert.deepEqual(r.map((x) => x.owedPaise), [3333, 3333, 3334]);
});

test('shares 2:1', () => {
  const r = weightedSplit(90000, [{ userId: 1, weight: 2 }, { userId: 3, weight: 1 }]);
  assert.deepEqual(r.map((x) => x.owedPaise), [60000, 30000]);
});

test('100 paise teen barabar shares, bacha paisa chhoti id ko', () => {
  const r = weightedSplit(100, [
    { userId: 1, weight: 1 }, { userId: 2, weight: 1 }, { userId: 3, weight: 1 },
  ]);
  assert.deepEqual(r.map((x) => x.owedPaise), [34, 33, 33]);
});

test('weighted total hamesha match kare (1000 random cases)', () => {
  for (let i = 0; i < 1000; i++) {
    const total = Math.floor(Math.random() * 1_000_000) + 1;
    const n = Math.floor(Math.random() * 8) + 1;
    const weights = Array.from({ length: n }, (_, k) => ({
      userId: k + 1,
      weight: Math.floor(Math.random() * 100) + 1,
    }));
    assert.equal(sumOf(weightedSplit(total, weights).map((x) => x.owedPaise)), total);
  }
});
test('itemized: pizza and pasta without extra', () => {
  const r = itemizedSplit([
    { pricePaise: 50000, userIds: [1, 2] },
    { pricePaise: 40000, userIds: [2, 3] },
  ]);
  assert.deepEqual(r, [
    { userId: 1, owedPaise: 25000 },
    { userId: 2, owedPaise: 45000 },
    { userId: 3, owedPaise: 20000 },
  ]);
});

test('itemized: extra shared in proportion', () => {
  const r = itemizedSplit([
    { pricePaise: 50000, userIds: [1, 2] },
    { pricePaise: 40000, userIds: [2, 3] },
  ], 9000);
  assert.deepEqual(r.map((x) => x.owedPaise), [27500, 49500, 22000]);
});

test('itemized: total always matches (500 random cases)', () => {
  for (let i = 0; i < 500; i++) {
    const n = Math.floor(Math.random() * 5) + 1;
    const items = Array.from({ length: n }, () => {
      const count = Math.floor(Math.random() * 4) + 1;
      return {
        pricePaise: Math.floor(Math.random() * 100000) + 1,
        userIds: Array.from({ length: count }, (_, k) => k + 1),
      };
    });
    const extra = Math.floor(Math.random() * 20000);
    const total = items.reduce((s, it) => s + it.pricePaise, 0) + extra;
    assert.equal(sumOf(itemizedSplit(items, extra).map((x) => x.owedPaise)), total);
  }
});
