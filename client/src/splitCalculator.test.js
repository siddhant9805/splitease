import test from 'node:test';
import assert from 'node:assert/strict';
import { itemizedSplit } from './splitCalculator.js';

test('itemized preview matches backend numbers', () => {
  const r = itemizedSplit([
    { pricePaise: 50000, userIds: [1, 2] },
    { pricePaise: 40000, userIds: [2, 3] },
  ], 9000);
  assert.deepEqual(r.map((x) => x.owedPaise), [27500, 49500, 22000]);
});