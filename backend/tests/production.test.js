// Settings that only apply on the real server (NODE_ENV=production)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend({ env: { NODE_ENV: 'production', COOKIE_SAMESITE: 'none', MAIL_MODE: 'console' } })));
after(() => app.stop());

test('the cookie is sent over HTTPS only, and to another site when COOKIE_SAMESITE=none', async () => {
  const { browser } = await app.signedIn();
  assert.match(browser.setCookie, /HttpOnly/i);
  assert.match(browser.setCookie, /Secure/i);
  assert.match(browser.setCookie, /SameSite=None/i);
});

test('email links are never printed on the real server', async () => {
  await app.client().post('/api/auth/signup', { email: 'prod@example.com', password: PASSWORD });
  assert.doesNotMatch(app.logs.join('\n'), /token=/);
});

test('a broken request gets a 400 without internal details', async () => {
  const res = await app.client().send('POST', '/api/auth/login', '{broken');
  assert.equal(res.status, 400);
  assert.doesNotMatch(res.text, /node_modules|at JSON|\.js:/);
});
