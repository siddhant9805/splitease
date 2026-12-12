import test from 'node:test';
import assert from 'node:assert/strict';
import { toPaise, toRupeeString, formatMoney } from './money.js';

test('toPaise converts valid amounts', () => {
  assert.equal(toPaise('450.50'), 45050);
  assert.equal(toPaise('450'), 45000);
  assert.equal(toPaise('0.29'), 29);
  assert.equal(toPaise('0.5'), 50);
});

test('toPaise rejects invalid amounts', () => {
  for (const bad of ['', 'abc', '-5', '1.234', '1,5', '.5']) {
    assert.equal(toPaise(bad), null);
  }
});

test('formatMoney formats paise', () => {
  assert.equal(formatMoney(45050), '₹450.50');
  assert.equal(formatMoney(5), '₹0.05');
  assert.equal(formatMoney(-2500), '-₹25.00');
});
test('toRupeeString converts paise to input strings', () => {
  assert.equal(toRupeeString(45050), '450.50');
  assert.equal(toRupeeString(45000), '450');
  assert.equal(toRupeeString(5), '0.05');
});