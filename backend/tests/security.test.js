// Who may call what, tokens, headers, rate limits and connection settings
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { X509Certificate } = require('node:crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { startBackend, BACKEND, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());

// Reads the routes from the code, so a route added later is checked too
const routesOf = (router, mount) =>
  router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) => Object.keys(layer.route.methods).map((m) => [m.toUpperCase(), mount + layer.route.path.replace(/:\w+/g, 'NH3-SIM-001')]));

// Auth routes that must work without an access token
const PUBLIC = ['signup', 'login', 'verify-email', 'forgot-password', 'reset-password', 'refresh', 'logout'].map((r) => `POST /api/auth/${r}`);

// ---------- Access ----------
// Every route that needs an access token
function protectedRoutes() {
  const auth = require('../auth');
  const devices = require('../devices');
  const limits = require('../limits');
  const routes = [
    ...routesOf(auth.router, '/api/auth'),
    ...routesOf(auth.adminRouter, '/api/admin'),
    ...routesOf(devices.adminRouter, '/api/admin/devices'),
    ...routesOf(devices.router, '/api/devices'),
    ...routesOf(limits.router, '/api/devices'),
  ];
  assert.ok(routes.length > 25);
  return routes.filter((r) => !PUBLIC.includes(r.join(' ')));
}

test('without signing in, only the public auth routes answer', async () => {
  for (const [method, url] of protectedRoutes()) {
    const res = await app.client().send(method, url, method === 'GET' ? undefined : {});
    assert.deepEqual([res.status, res.body.error], [401, 'Not logged in'], `${method} ${url}`);
  }
});

test('with a temporary password, only "who am I" and "change password" answer', async () => {
  const { browser } = await app.signedIn({ role: 'admin', mustChangePassword: true });
  const allowed = ['GET /api/auth/me', 'POST /api/auth/change-password'];
  for (const [method, url] of protectedRoutes()) {
    const res = await browser.send(method, url, method === 'GET' ? undefined : {});
    const blocked = res.status === 403 && res.body.code === 'password_change_required';
    assert.equal(blocked, !allowed.includes(`${method} ${url}`), `${method} ${url}: ${res.status}`);
  }
  await browser.refresh();
  assert.equal((await browser.get('/api/admin/users')).status, 403, 'a refresh does not lift the block');
});

test('no reply of the API may be kept by the browser or by a server in between', async () => {
  const { browser } = await app.signedIn({ role: 'admin' });
  const check = (res, what) => assert.equal(res.headers.get('cache-control'), 'no-store', `${what}: ${res.status}`);
  for (const [method, url] of protectedRoutes()) {
    const body = method === 'GET' ? undefined : {};
    check(await app.client().send(method, url, body), `${method} ${url}, signed out`);
    if (!url.endsWith('/logout')) check(await browser.send(method, url, body), `${method} ${url}`);
  }
  for (const route of PUBLIC) check(await app.client().post(route.split(' ')[1]), route);
  check(await browser.get('/api/no-such-page'), 'unknown address');
  check(await browser.send('POST', '/api/auth/login', '{broken'), 'broken request');
  check(await browser.send('OPTIONS', '/api/devices', undefined, { 'access-control-request-method': 'GET' }), 'CORS question');
});

test('admin routes answer 403 to a normal user', async () => {
  const { browser } = await app.signedIn();
  const routes = [...routesOf(require('../auth').adminRouter, '/api/admin'), ...routesOf(require('../devices').adminRouter, '/api/admin/devices')];
  assert.equal(routes.length, 4);
  for (const [method, url] of routes) {
    assert.equal((await browser.send(method, url, method === 'GET' ? undefined : {})).status, 403, `${method} ${url}`);
  }
});

test('an admin registers a code, sees every device with its owner, and can unlink', async () => {
  const { browser } = await app.signedIn({ role: 'admin' });
  const { user } = await app.signedIn();
  const created = await browser.post('/api/admin/devices', { deviceCode: 'nh3-adm', name: 'Pond' });
  assert.deepEqual([created.status, created.body.deviceCode], [201, 'NH3-ADM']);
  assert.equal((await browser.post('/api/admin/devices', { deviceCode: 'NH3-ADM' })).status, 409);
  assert.equal((await browser.post('/api/admin/devices', { deviceCode: 'x' })).status, 400);
  await app.query("insert into user_devices (user_id, device_code) values ($1, 'NH3-ADM')", [user.id]);
  const owner = async () => (await browser.get('/api/admin/devices')).body.find((d) => d.deviceCode === 'NH3-ADM').owner;
  assert.equal(await owner(), user.email);
  assert.equal((await browser.get('/api/devices/NH3-ADM/latest')).status, 200);
  assert.equal((await browser.delete('/api/admin/devices/NH3-ADM/owner')).status, 204);
  assert.equal(await owner(), null);
  assert.equal((await browser.delete('/api/admin/devices/NH3-ADM/owner')).status, 404);
  const users = await browser.get('/api/admin/users');
  assert.doesNotMatch(users.text, /password_?hash|\$2[aby]\$/i);
});

// ---------- Access tokens ----------
test('the access token lasts 15 minutes', async () => {
  const { browser } = await app.signedIn();
  const { iat, exp } = jwt.decode(browser.token);
  assert.equal(exp - iat, 15 * 60);
});

test('forged, expired and foreign access tokens are refused', async () => {
  const { user } = await app.signedIn();
  const claims = { role: 'admin', email: user.email };
  const good = { subject: String(user.id), issuer: 'iot-sensor-dashboard', audience: 'iot-sensor-dashboard-web', expiresIn: '15m' };
  const secret = process.env.JWT_SECRET;
  const status = async (token) => {
    const browser = app.client();
    browser.token = token;
    return (await browser.get('/api/admin/users')).status;
  };
  assert.equal(await status(jwt.sign(claims, secret, good)), 200, 'control: a correct token works');
  const bad = {
    'wrong secret': jwt.sign(claims, 'other-secret', good),
    'no signature': jwt.sign(claims, '', { ...good, algorithm: 'none' }),
    'other algorithm': jwt.sign(claims, secret, { ...good, algorithm: 'HS512' }),
    expired: jwt.sign(claims, secret, { ...good, expiresIn: -1 }),
    'other issuer': jwt.sign(claims, secret, { ...good, issuer: 'someone' }),
    'other audience': jwt.sign(claims, secret, { ...good, audience: 'someone' }),
    nonsense: 'abc',
  };
  for (const [name, token] of Object.entries(bad)) assert.equal(await status(token), 401, name);
});

// ---------- Browser protection ----------
test('only the website may call the API with cookies', async () => {
  const from = async (origin) => (await app.client().get('/health', { origin })).headers;
  const ours = await from('http://localhost:5173');
  assert.equal(ours.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(ours.get('access-control-allow-credentials'), 'true');
  assert.equal((await from('https://evil.example')).get('access-control-allow-origin'), null);
  assert.ok(ours.get('strict-transport-security'));
  assert.equal(ours.get('x-powered-by'), null);
});

test('SQL in a field is treated as plain text', async () => {
  const { browser } = await app.signedIn();
  const text = "'); drop table users; --";
  assert.equal((await browser.post('/api/auth/profile', { displayName: text })).body.user.displayName, text);
  assert.equal((await app.client().login("x'or'1'='1@example.com")).status, 401);
  assert.equal((await browser.get('/api/auth/me')).status, 200);
});

// ---------- Rate limits ----------
test('guessing passwords is stopped after 20 tries from one address', async () => {
  const user = await app.createUser();
  const browser = app.client();
  for (let i = 0; i < 20; i += 1) assert.equal((await browser.login(user.email, { password: 'Wrong1234' })).status, 401);
  assert.equal((await browser.login(user.email)).status, 429);
});

test('saving the profile and closing the tour do not use up the sign-in attempts', async () => {
  const { browser, user } = await app.signedIn();
  for (let i = 0; i < 12; i += 1) {
    assert.equal((await browser.post('/api/auth/profile', { displayName: `Name ${i}` })).status, 200);
    assert.equal((await browser.post('/api/auth/onboarding', { hidden: true })).status, 200);
  }
  const neighbour = app.client({ ip: browser.ip }); // same network
  assert.equal((await neighbour.login(user.email)).status, 200);
});

test('many people on one network can sign in: only failed tries count', async () => {
  const user = await app.createUser();
  const ip = '10.9.0.1';
  for (let i = 0; i < 25; i += 1) assert.equal((await app.client({ ip }).login(user.email)).status, 200, `sign in ${i + 1}`);
});

test('someone who ran out of sign-in tries can still reset the password', async () => {
  const user = await app.createUser();
  const browser = app.client();
  for (let i = 0; i < 21; i += 1) await browser.login(user.email, { password: 'Wrong1234' });
  assert.equal((await browser.post('/api/auth/forgot-password', { email: user.email })).status, 200);
  const { token } = app.emailsTo(user.email).at(-1);
  assert.equal((await browser.post('/api/auth/reset-password', { token, newPassword: 'Newpass123' })).status, 200);
});

test('the limits of a signed-in person do not touch others on the same network', async () => {
  const busy = await app.signedIn();
  const neighbour = await app.signedIn();
  neighbour.browser.ip = busy.browser.ip;
  const save = (browser) => browser.post('/api/auth/profile', { displayName: 'Name' });
  let tries = 0;
  while ((await save(busy.browser)).status === 200) {
    tries += 1;
    assert.ok(tries < 200, 'there must be a limit');
  }
  assert.equal((await save(neighbour.browser)).status, 200);
});

test('guessing the current password is stopped after 20 tries, also from changing addresses', async () => {
  const { browser } = await app.signedIn();
  const guess = (i) => {
    browser.ip = `10.8.0.${i + 1}`;
    return browser.post('/api/auth/change-password', { currentPassword: 'Wrong1234', newPassword: 'Newpass123' });
  };
  for (let i = 0; i < 20; i += 1) assert.equal((await guess(i)).status, 401);
  assert.equal((await guess(20)).status, 429);
});

test('sign up, email requests and links are each limited to 20 per address', async () => {
  const requests = {
    signup: (i) => ({ email: `limit${i}@example.com`, password: PASSWORD }),
    'forgot-password': () => ({ email: 'nobody@example.com' }),
    'verify-email': () => ({ token: 'f'.repeat(64) }),
    'reset-password': () => ({ token: 'f'.repeat(64), newPassword: PASSWORD }),
  };
  for (const [route, body] of Object.entries(requests)) {
    const browser = app.client();
    for (let i = 0; i < 20; i += 1) assert.notEqual((await browser.post(`/api/auth/${route}`, body(i))).status, 429, route);
    assert.equal((await browser.post(`/api/auth/${route}`, body(20))).status, 429, route);
  }
});

// ---------- Connections and settings ----------
test('the backend subscribes to the device topics, and the example broker address uses TLS', () => {
  app.mqtt.emit('connect');
  assert.deepEqual(app.mqtt.subscriptions, ['devices/+/readings', 'devices/+/status']);
  assert.match(fs.readFileSync(path.join(BACKEND, '.env.example'), 'utf8'), /^MQTT_URL=mqtts:\/\/.*:8883$/m);
  const [, options] = app.mqttConnect[0];
  assert.notEqual(options.rejectUnauthorized, false);
});

test('the database certificate is checked, with the certificate of Supabase', () => {
  const { ssl } = app.poolOptions();
  assert.equal(ssl.rejectUnauthorized, true);
  assert.equal(ssl.checkServerIdentity, undefined); // so the name of the server is checked too
  const certificate = new X509Certificate(ssl.ca);
  assert.equal(certificate.ca, true);
  assert.match(certificate.subject, /O=Supabase Inc/);
  assert.doesNotMatch(ssl.ca, /PRIVATE KEY/);
});

test('.env.example has no value for any password or secret', () => {
  const lines = fs.readFileSync(path.join(BACKEND, '.env.example'), 'utf8').split(/\r?\n/);
  const filled = lines.filter((line) => /^\w*(PASSWORD|SECRET|TOKEN|DATABASE_URL)=./.test(line)).map((line) => line.split('=')[0]);
  assert.deepEqual(filled, []);
});

test('every table has row level security, so the public Supabase API cannot read it', async () => {
  const { rows } = await app.query(
    `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`
  );
  assert.deepEqual(rows, []);
});

test('passwords and tokens are not written to the log', async () => {
  const { browser } = await app.signedIn();
  const log = app.logs.join('\n');
  for (const secret of [PASSWORD, browser.token, browser.cookie, 'test-only-secret']) assert.ok(!log.includes(secret));
});
