import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPassword } from './passwordPolicy.js';

test('a strong password is accepted', () => {
  assert.equal(checkPassword('Tr1p-To-Goa!'), null);
});

test('each missing character type gets its own message', () => {
  assert.match(checkPassword('Ab1!'), /at least 8/);
  assert.match(checkPassword('ABCDEFG1!'), /lowercase/);
  assert.match(checkPassword('abcdefg1!'), /uppercase/);
  assert.match(checkPassword('Abcdefgh!'), /number/);
  assert.match(checkPassword('Abcdefg12'), /special/);
  assert.match(checkPassword('Abcdef 12'), /special/); // a space is not a special character
});

test('72 bytes is accepted, 73 bytes is rejected', () => {
  const ok = 'Aa1!' + 'x'.repeat(68);
  assert.equal(Buffer.byteLength(ok), 72);
  assert.equal(checkPassword(ok), null);
  assert.match(checkPassword(ok + 'x'), /too long/);
});

test('length is counted in bytes, not characters', () => {
  // 'ऐ' is 3 bytes in UTF-8, so 25 of them already pass 72 bytes while being only 25 characters
  assert.match(checkPassword('Aa1!' + 'ऐ'.repeat(25)), /too long/);
});

test('very common passwords are rejected even when they pass the character rules', () => {
  assert.match(checkPassword('Password@123'), /too common/);
  assert.match(checkPassword('P@ssw0rd'), /too common/);
});