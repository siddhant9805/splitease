import test from 'node:test';
import assert from 'node:assert/strict';
import { simplifyDebts } from './debtSimplifier.js';

test('A +2000, B -1000, C -1000', () => {
  const r = simplifyDebts([
    { userId: 1, net: 2000 }, { userId: 2, net: -1000 }, { userId: 3, net: -1000 },
  ]);
  assert.deepEqual(r, [
    { from: 2, to: 1, amountPaise: 1000 },
    { from: 3, to: 1, amountPaise: 1000 },
  ]);
});

test('sab barabar, koi payment nahi', () => {
  assert.deepEqual(simplifyDebts([{ userId: 1, net: 0 }, { userId: 2, net: 0 }]), []);
});

test('chain: A->B->C ek payment me', () => {
  // A ko B ko 500 dene the, B ko C ko 500. Net: A -500, B 0, C +500
  const r = simplifyDebts([
    { userId: 1, net: -500 }, { userId: 2, net: 0 }, { userId: 3, net: 500 },
  ]);
  assert.deepEqual(r, [{ from: 1, to: 3, amountPaise: 500 }]);
});

test('random: payments se sabka balance 0 ho, aur n-1 se zyada payments nahi (500 cases)', () => {
  for (let i = 0; i < 500; i++) {
    const n = Math.floor(Math.random() * 8) + 2;
    const nets = Array.from({ length: n - 1 }, (_, k) => ({
      userId: k + 1,
      net: Math.floor(Math.random() * 20001) - 10000,
    }));
    const total = nets.reduce((a, b) => a + b.net, 0);
    nets.push({ userId: n, net: -total }); // jod hamesha 0

    const payments = simplifyDebts(nets);
    const left = new Map(nets.map((x) => [x.userId, x.net]));
    for (const p of payments) {
      left.set(p.from, left.get(p.from) + p.amountPaise);
      left.set(p.to, left.get(p.to) - p.amountPaise);
    }
    for (const v of left.values()) assert.equal(v, 0);
    assert.ok(payments.length <= n - 1);
  }
});