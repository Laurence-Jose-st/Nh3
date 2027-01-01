// Sign up, sign in, "Stay signed in", session refresh and sign out
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());

const days = (n) => n * 24 * 60 * 60;
const sessionsOf = async (user) =>
  (await app.query('select * from refresh_tokens where user_id = $1 order by id', [user.id])).rows;

// ---------- Sign up ----------
test('sign up creates an unverified normal user and sends a verification link', async () => {
  const browser = app.client();
  const res = await browser.post('/api/auth/signup', { email: '  New.Person@Example.com ', password: PASSWORD, role: 'admin' });
  assert.equal(res.status, 201);
  assert.equal(browser.cookie, null, 'signing up does not sign in');

  const { rows } = await app.query("select * from users where email = 'new.person@example.com'");
  assert.equal(rows.length, 1, 'the address is saved trimmed and in lower case');
  assert.equal(rows[0].role, 'user', 'the role in the request is ignored');
  assert.equal(rows[0].email_verified_at, null);
  assert.notEqual(rows[0].password_hash, PASSWORD);

  const [mail] = app.emailsTo('new.person@example.com');
  assert.match(mail.text, /http:\/\/localhost:5173\/verify-email\?token=[0-9a-f]{64}/);
});

test('every password is hashed with bcrypt at cost 12', () => {
  assert.ok(app.hashCosts.length > 0);
  assert.ok(app.hashCosts.every((cost) => cost === 12));
});

test('sign up with a taken address gives the same reply and changes nothing', async () => {
  const user = await app.createUser();
  const fresh = await app.client().post('/api/auth/signup', { email: 'unused@example.com', password: PASSWORD });
  const taken = await app.client().post('/api/auth/signup', { email: user.email.toUpperCase(), password: 'Another123' });
  assert.equal(taken.status, fresh.status);
  assert.equal(taken.body.message, fresh.body.message);
  assert.deepEqual(Object.keys(taken.body), Object.keys(fresh.body));

  const { rows } = await app.query('select password_hash from users where id = $1', [user.id]);
  assert.equal(rows[0].password_hash, user.password_hash);
  const [mail] = app.emailsTo(user.email);
  assert.match(mail.subject, /already have/);
  assert.equal(mail.token, undefined);
});

test('sign up refuses bad emails and weak passwords', async () => {
  const bad = [
    { email: 'not-an-email', password: PASSWORD },
    { email: 'a b@example.com', password: PASSWORD },
    { email: ['x@example.com'], password: PASSWORD },
    { password: PASSWORD },
    { email: 'weak@example.com', password: 'Short1' },
    { email: 'weak@example.com', password: 'onlyletters' },
    { email: 'weak@example.com', password: '1234567890' },
    { email: 'weak@example.com', password: `a1${'x'.repeat(71)}` }, // 73 bytes
    { email: 'weak@example.com', password: `a1${'é'.repeat(36)}` }, // 38 characters but 74 bytes
    { email: 'weak@example.com' },
  ];
  const browser = app.client();
  for (const body of bad) assert.equal((await browser.post('/api/auth/signup', body)).status, 400, JSON.stringify(body));
  const longest = await browser.post('/api/auth/signup', { email: 'longest@example.com', password: `a1${'x'.repeat(70)}` });
  assert.equal(longest.status, 201, '72 bytes is allowed');
});

// ---------- Sign in ----------
test('sign in returns the public user fields and never the password hash', async () => {
  const { browser, user } = await app.signedIn();
  const { body, text } = await browser.get('/api/auth/me');
  assert.deepEqual(Object.keys(body.user).sort(), [
    'avatar', 'createdAt', 'displayName', 'email', 'emailVerified', 'id', 'mustChangePassword', 'onboardingHidden',
    'profileDone', 'role', 'timeZone',
  ]);
  assert.equal(body.user.id, String(user.id));
  assert.ok(!text.includes('$2'), 'no bcrypt hash in the reply');
});

test('a wrong password and an unknown email give the same answer', async () => {
  const user = await app.createUser();
  const wrong = await app.client().login(user.email, { password: 'Wrong1234' });
  const unknown = await app.client().login('nobody@example.com');
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
});

test('sign in works by email only, whatever the capital letters', async () => {
  const user = await app.createUser({ email: 'caps@example.com' });
  await app.query("update users set username = 'capsname' where id = $1", [user.id]);
  assert.equal((await app.client().login('CAPS@Example.com')).status, 200);
  assert.equal((await app.client().login('capsname')).status, 400);
});

// ---------- Stay signed in ----------
test('"Stay signed in" ticked: the cookie and the session last 30 days', async () => {
  const { browser, user } = await app.signedIn({ remember: true });
  assert.match(browser.setCookie, /HttpOnly/i);
  assert.match(browser.setCookie, /SameSite=Lax/i);
  assert.match(browser.setCookie, /Path=\/api\/auth/i);
  assert.match(browser.setCookie, new RegExp(`Max-Age=${days(30)}`));
  const [session] = await sessionsOf(user);
  const seconds = (new Date(session.expires_at) - Date.now()) / 1000;
  assert.ok(Math.abs(seconds - days(30)) < 60);
});

test('not ticked: a cookie that ends with the browser, and 24 hours on the server', async () => {
  for (const remember of [undefined, false, 'true', 1]) {
    const { browser, user } = await app.signedIn({ remember });
    assert.doesNotMatch(browser.setCookie, /Max-Age|Expires/i, `remember: ${remember}`);
    const [session] = await sessionsOf(user);
    assert.equal(session.remember, false);
    assert.ok(Math.abs((new Date(session.expires_at) - Date.now()) / 1000 - days(1)) < 60);
  }
});

test('a refresh keeps the "Stay signed in" choice', async () => {
  const kept = await app.signedIn({ remember: true });
  const session = await app.signedIn({ remember: false });
  assert.equal((await kept.browser.refresh()).status, 200);
  assert.equal((await session.browser.refresh()).status, 200);
  assert.match(kept.browser.setCookie, /Max-Age/i);
  assert.doesNotMatch(session.browser.setCookie, /Max-Age|Expires/i);
});

// ---------- Refresh ----------
test('the refresh token is stored as a hash and replaced on every use', async () => {
  const { browser, user } = await app.signedIn();
  const first = browser.cookie;
  assert.equal((await browser.refresh()).status, 200);
  assert.notEqual(browser.cookie, first);
  const sessions = await sessionsOf(user);
  assert.equal(sessions.length, 2);
  assert.ok(sessions[0].revoked_at);
  assert.equal(sessions[1].revoked_at, null);
  assert.ok(sessions.every((s) => s.token_hash !== first && s.token_hash !== browser.cookie));
});

test('a stolen, already used refresh token ends every session of that user', async () => {
  const { browser, user } = await app.signedIn();
  const thief = app.client();
  thief.cookie = browser.cookie;
  await browser.refresh();
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  assert.equal((await thief.refresh()).status, 401);
  assert.equal((await browser.refresh()).status, 401);
});

test('after a theft alarm, the old tokens cannot end the session of the next sign in', async () => {
  const { browser, user } = await app.signedIn();
  const thief = app.client();
  thief.cookie = browser.cookie;
  await browser.refresh();
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  await thief.refresh(); // the alarm: every session ends
  const again = app.client();
  await again.login(user.email);
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  assert.equal((await browser.refresh()).status, 401);
  assert.equal((await thief.refresh()).status, 401);
  assert.equal((await again.refresh()).status, 200);
});

test('refresh refuses missing, unknown and expired cookies', async () => {
  const browser = app.client();
  assert.equal((await browser.refresh()).status, 401);
  browser.cookie = 'f'.repeat(96);
  assert.equal((await browser.refresh()).status, 401);

  const old = await app.signedIn();
  await app.age('refresh_tokens', 'expires_at', 'user_id = $1', [old.user.id], days(2));
  assert.equal((await old.browser.refresh()).status, 401);
});

test('refresh and sign out need the X-Requested-With header (protection against other websites)', async () => {
  const { browser } = await app.signedIn();
  for (const route of ['refresh', 'logout']) {
    assert.equal((await browser.post(`/api/auth/${route}`, {}, { 'x-requested-with': '' })).status, 403);
  }
  assert.equal((await browser.refresh()).status, 200, 'the session still works');
});

// Tabs share one cookie, so a slower tab can send the token that a faster tab has just used
test('a second tab that refreshes just after the first stays signed in and leaves the new cookie alone', async () => {
  const { browser, user } = await app.signedIn();
  const slowTab = app.client();
  slowTab.cookie = browser.cookie;
  assert.equal((await browser.refresh()).status, 200);
  const res = await slowTab.refresh();
  assert.equal(res.status, 200);
  assert.equal(res.headers.getSetCookie().length, 0, 'the cookie of the first tab must stay');
  assert.equal((await slowTab.get('/api/auth/me')).body.user.id, String(user.id));

  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  assert.equal((await browser.refresh()).status, 200, 'the session goes on as usual');
});

test('five tabs refreshing at the same moment all stay signed in, with one new cookie', async () => {
  const { browser, user } = await app.signedIn();
  const tabs = Array.from({ length: 5 }, () => Object.assign(app.client(), { cookie: browser.cookie }));
  const results = await Promise.all(tabs.map((tab) => tab.refresh()));
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200, 200]);
  assert.equal(results.filter((r) => r.headers.getSetCookie().length > 0).length, 1);
  const live = (await sessionsOf(user)).filter((s) => !s.revoked_at);
  assert.equal(live.length, 1, 'no extra sessions are left behind');
});

test('an already used token is accepted for 10 seconds only', async () => {
  const { browser, user } = await app.signedIn();
  const late = app.client();
  late.cookie = browser.cookie;
  await browser.refresh();
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 11);
  assert.equal((await late.refresh()).status, 401);
});

test('after signing out the token is refused at once, and using it later does not end other sessions', async () => {
  const { browser, user } = await app.signedIn();
  const phone = app.client();
  await phone.login(user.email);
  const oldTab = app.client();
  oldTab.cookie = browser.cookie;
  const stale = oldTab.cookie;
  await browser.post('/api/auth/logout');
  assert.equal((await oldTab.refresh()).status, 401);
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  oldTab.cookie = stale;
  assert.equal((await oldTab.refresh()).status, 401);
  assert.equal((await phone.refresh()).status, 200, 'this was a sign-out, not a theft');
});

// ---------- Sign out ----------
test('sign out ends this session only, and clears the cookie', async () => {
  const { browser, user } = await app.signedIn();
  const phone = app.client();
  await phone.login(user.email);
  const used = browser.cookie;
  assert.equal((await browser.post('/api/auth/logout')).status, 204);
  assert.equal(browser.cookie, null);
  browser.cookie = used;
  assert.equal((await browser.refresh()).status, 401);
  assert.equal((await phone.refresh()).status, 200);
});
