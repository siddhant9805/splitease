import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCachedRole, memberGeneration, rememberRole, clearMembers } from './memberCache.js';

test('a remembered role is returned, an unknown user is not', () => {
  rememberRole(801, 1, 'admin', memberGeneration(801));
  assert.equal(getCachedRole(801, 1), 'admin');
  assert.equal(getCachedRole(801, 2), null);
  assert.equal(getCachedRole(802, 1), null);
});

test('clearMembers forgets everyone in that group only', () => {
  rememberRole(811, 1, 'member', memberGeneration(811));
  rememberRole(812, 1, 'member', memberGeneration(812));
  clearMembers(811);
  assert.equal(getCachedRole(811, 1), null);
  assert.equal(getCachedRole(812, 1), 'member');
});

test('an answer read before a membership change is not stored', () => {
  const started = memberGeneration(821);
  clearMembers(821); // a member was removed while the query was running
  rememberRole(821, 1, 'member', started);
  assert.equal(getCachedRole(821, 1), null);
});