// Which address the request limits count, on the real server. Requests arrive in two ways:
//   visitor -> Vercel -> Render's proxies -> backend   (the website; Vercel adds the secret)
//   visitor -> Render's proxies -> backend             (somebody opens the onrender.com address)
// Each proxy adds the address it got the request from at the end of X-Forwarded-For.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend } = require('./helpers/backend');
const { readSettings } = require('../visitorAddress');

const SECRET = 'test-only-'.repeat(4);
const VERCEL = '192.0.2.10'; // the address that Render sees for everything that Vercel sends
const EDGE = '198.51.100.7'; // the first of Render's two proxies, as seen by the second

let app;
before(async () => (app = await startBackend({ env: { NODE_ENV: 'production', MAIL_MODE: 'console', TRUST_PROXY_HOPS: '2', PROXY_SECRET: SECRET, PROXY_CHECK: 'true' } })));
after(() => app.stop());

const throughVercel = (visitor, secret = SECRET) => ({ 'x-forwarded-for': `${visitor}, ${VERCEL}, ${EDGE}`, 'x-proxy-secret': secret });
const direct = (visitor, fake) => ({ 'x-forwarded-for': `${fake ? `${fake}, ` : ''}${visitor}, ${EDGE}` });
const wrongPassword = async (headers) =>
  (await app.client().post('/api/auth/login', { email: 'nobody@example.com', password: 'Wrong0000' }, headers)).status;

test('through Vercel each visitor is counted separately', async () => {
  for (let i = 0; i < 20; i += 1) assert.equal(await wrongPassword(throughVercel('203.0.113.1')), 401);
  assert.equal(await wrongPassword(throughVercel('203.0.113.1')), 429);
  assert.equal(await wrongPassword(throughVercel('203.0.113.2')), 401, 'another visitor can still sign in');
});

test('a made-up address does not help on the onrender.com address', async () => {
  for (let i = 0; i < 20; i += 1) assert.equal(await wrongPassword(direct('203.0.113.3', `10.9.9.${i}`)), 401);
  assert.equal(await wrongPassword(direct('203.0.113.3', '10.9.9.99')), 429);
  assert.equal(await wrongPassword(direct('203.0.113.4')), 401, 'another visitor can still sign in');
});

test('pretending to be Vercel without the right secret does not help either', async () => {
  const guesses = ['', 'wrong', '$PROXY_SECRET', `${SECRET}x`];
  for (let i = 0; i < 20; i += 1) assert.equal(await wrongPassword(throughVercel(`10.8.8.${i}`, guesses[i % 4])), 401);
  assert.equal(await wrongPassword(throughVercel('10.8.8.99', 'wrong')), 429);
});

test('the check writes the addresses to the log, not in the reply, and never the secret', async () => {
  const res = await app.client().get('/api/proxy-check', throughVercel('203.0.113.5'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(res.text, /203\.0\.113\.5/);
  const log = app.logs.join('\n');
  assert.match(log, /through Vercel: yes.*counted as 203\.0\.113\.5/);
  assert.match(log, /1: 198\.51\.100\.7\n.*2: 192\.0\.2\.10\n.*3: 203\.0\.113\.5/);
  assert.ok(!log.includes(SECRET));
  await app.client().get('/api/proxy-check', direct('203.0.113.6', '"<odd text>'));
  assert.match(app.logs.at(-1), /through Vercel: no.*counted as 203\.0\.113\.6/);
  assert.doesNotMatch(app.logs.at(-1), /odd text/);
});

test('without good settings it stays on the safe side', () => {
  assert.deepEqual(readSettings({ NODE_ENV: 'production' }), { hops: 1, secret: null, check: false, problems: [] });
  assert.equal(readSettings({ TRUST_PROXY_HOPS: '3', PROXY_SECRET: SECRET }).hops, 0, 'on your own computer there is no proxy');
  for (const value of ['0', '-1', '1.5', 'two', '11']) {
    const settings = readSettings({ NODE_ENV: 'production', TRUST_PROXY_HOPS: value });
    assert.deepEqual([settings.hops, settings.problems.length], [1, 1], value);
  }
  const short = readSettings({ NODE_ENV: 'production', PROXY_SECRET: 'short' });
  assert.deepEqual([short.secret, short.problems.length], [null, 1]);
  assert.ok(!short.problems[0].includes('short,'));
});
