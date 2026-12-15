import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidDate, nextRunDate, firstOnOrAfter } from './recurrence.js';

test('isValidDate accepts real dates and rejects impossible ones', () => {
  assert.equal(isValidDate('2027-02-28'), true);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2027-02-29'), false);
  assert.equal(isValidDate('2027-02-30'), false);
  assert.equal(isValidDate('2027-13-01'), false);
  assert.equal(isValidDate('2027-1-1'), false);
  assert.equal(isValidDate(null), false);
});

test('weekly adds 7 days across month and year ends', () => {
  assert.equal(nextRunDate('2027-01-01', 'weekly', 1), '2027-01-08');
  assert.equal(nextRunDate('2027-01-28', 'weekly', 28), '2027-02-04');
  assert.equal(nextRunDate('2026-12-28', 'weekly', 28), '2027-01-04');
});

test('monthly keeps the anchor day and clamps short months', () => {
  let d = '2027-01-31';
  d = nextRunDate(d, 'monthly', 31);
  assert.equal(d, '2027-02-28');
  d = nextRunDate(d, 'monthly', 31);
  assert.equal(d, '2027-03-31');
  d = nextRunDate(d, 'monthly', 31);
  assert.equal(d, '2027-04-30');
});

test('monthly handles leap years and the December rollover', () => {
  assert.equal(nextRunDate('2028-01-31', 'monthly', 31), '2028-02-29');
  assert.equal(nextRunDate('2026-12-15', 'monthly', 15), '2027-01-15');
});

test('firstOnOrAfter skips missed runs and keeps a future date unchanged', () => {
  assert.equal(firstOnOrAfter('2027-01-10', '2027-03-20', 'monthly', 10), '2027-04-10');
  assert.equal(firstOnOrAfter('2027-01-10', '2027-01-10', 'monthly', 10), '2027-01-10');
  assert.equal(firstOnOrAfter('2027-05-01', '2027-03-20', 'monthly', 1), '2027-05-01');
  assert.equal(firstOnOrAfter('2027-01-01', '2027-01-20', 'weekly', 1), '2027-01-22');
});