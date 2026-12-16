import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import app from '../app.js';
import { createLimiter } from '../middleware/security.js';

async function listen(a) {
  const server = a.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return { server, base: `http://localhost:${server.address().port}` };
}

test('the limiter lets requests through until the limit, then answers 429 with JSON', async () => {
  const mini = express();
  mini.use(createLimiter({ limit: 3 }));
  mini.get('/x', (req, res) => res.json({ ok: true }));
  const { server, base } = await listen(mini);
  try {
    const codes = [];
    for (let i = 0; i < 5; i += 1) codes.push((await fetch(`${base}/x`)).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    const blocked = await fetch(`${base}/x`);
    assert.match((await blocked.json()).error, /Too many requests/);
  } finally {
    server.close();
  }
});

test('the real app sends security headers and hides that it runs Express', async () => {
  const { server, base } = await listen(app);
  try {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
  } finally {
    server.close();
  }
});