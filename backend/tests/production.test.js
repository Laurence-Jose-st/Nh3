// Settings that only apply on the real server (NODE_ENV=production)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const ConnectionParameters = require('pg/lib/connection-parameters');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
// An address that asks for a connection without the certificate check
const DATABASE_URL = 'postgresql://test:test@db.invalid:5432/test?sslmode=no-verify&application_name=amonha&ssl=0';
before(async () => {
  app = await startBackend({ env: { NODE_ENV: 'production', COOKIE_SAMESITE: 'none', MAIL_MODE: 'console', DATABASE_URL } });
});
after(() => app.stop());

test('the cookie is sent over HTTPS only, and to another site when COOKIE_SAMESITE=none', async () => {
  const { browser } = await app.signedIn();
  assert.match(browser.setCookie, /HttpOnly/i);
  assert.match(browser.setCookie, /Secure/i);
  assert.match(browser.setCookie, /SameSite=None/i);
});

test('the database address cannot turn the certificate check off', () => {
  const used = new ConnectionParameters(app.poolOptions()); // what pg makes of the settings
  assert.equal(used.ssl.rejectUnauthorized, true);
  assert.ok(used.ssl.ca);
  assert.equal(used.host, 'db.invalid');
  assert.equal(used.application_name, 'amonha'); // the rest of the address still counts
});

test('the address check is closed unless PROXY_CHECK is true', async () => {
  assert.equal((await app.client().get('/api/proxy-check')).status, 404);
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
