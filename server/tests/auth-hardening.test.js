import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';

const STRONG = 'Tr1p-To-Goa!';

async function withServer(fn) {
    const server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://localhost:${server.address().port}`;
    try {
        await fn(async (path, body) => {
            const res = await fetch(`${base}${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            return { status: res.status, body: await res.json() };
        });
    } finally {
        server.close();
    }
}

const uniqueEmail = (tag) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;

test('register rejects weak passwords with a clear message and accepts a strong one', async () => {
    await withServer(async (post) => {
        const weak = await post('/auth/register', { name: 'Weak User', email: uniqueEmail('weak'), password: 'password123' }); assert.equal(weak.status, 400);
        assert.match(weak.body.error, /uppercase/);

        const noSpecial = await post('/auth/register', { name: 'Weak User', email: uniqueEmail('weak'), password: 'Password123' });        assert.equal(noSpecial.status, 400);
        assert.match(noSpecial.body.error, /special/);

        const ok = await post('/auth/register', { name: 'Strong User', email: uniqueEmail('strong'), password: STRONG });
        assert.equal(ok.status, 201);
        assert.ok(ok.body.token);
    });
});

test('register: 72 byte password works, 73 byte password is rejected, long name and email are rejected', async () => {
    await withServer(async (post) => {
        const p72 = 'Aa1!' + 'x'.repeat(68);
        const ok = await post('/auth/register', { name: 'Limit User', email: uniqueEmail('p72'), password: p72 });
        assert.equal(ok.status, 201);

        const tooLong = await post('/auth/register', { name: 'Limit User', email: uniqueEmail('p73'), password: p72 + 'x' });
        assert.equal(tooLong.status, 400);
        assert.match(tooLong.body.error, /too long/);

        const longName = await post('/auth/register', { name: 'n'.repeat(101), email: uniqueEmail('name'), password: STRONG });
        assert.equal(longName.status, 400);

        const longEmail = await post('/auth/register', { name: 'Mail User', email: `${'a'.repeat(250)}@x.com`, password: STRONG });
        assert.equal(longEmail.status, 400);
    });
});

test('login: unknown email and wrong password give the same 401, and a normal login still works', async () => {
    await withServer(async (post) => {
        const email = uniqueEmail('login');
        const created = await post('/auth/register', { name: 'Login User', email, password: STRONG });
        assert.equal(created.status, 201);

        const wrongPassword = await post('/auth/login', { email, password: 'Wrong-Pass1!' });
        const unknownEmail = await post('/auth/login', { email: uniqueEmail('nobody'), password: 'Wrong-Pass1!' });
        assert.equal(wrongPassword.status, 401);
        assert.equal(unknownEmail.status, 401);
        assert.deepEqual(wrongPassword.body, unknownEmail.body);

        const good = await post('/auth/login', { email, password: STRONG });
        assert.equal(good.status, 200);
        assert.ok(good.body.token);
    });
});

test('login does not apply the new strength rules, so older weak passwords keep working', async () => {
    await withServer(async (post) => {
        // A short, weak password is only a login input here; it just fails with the normal 401, not a rule error.
        const res = await post('/auth/login', { email: uniqueEmail('old'), password: 'abc' });
        assert.equal(res.status, 401);
    });
});