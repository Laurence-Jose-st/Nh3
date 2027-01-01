// Change password, profile, and the saved state of the welcome tour
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());

const NEW_PASSWORD = 'Newpass123';
const change = (browser, currentPassword = PASSWORD, newPassword = NEW_PASSWORD) =>
  browser.post('/api/auth/change-password', { currentPassword, newPassword });

// ---------- Change password ----------
test('changing the password keeps this device signed in and signs out the others', async () => {
  const { browser, user } = await app.signedIn();
  const phone = app.client();
  await phone.login(user.email);
  assert.equal((await change(browser)).status, 200);
  assert.equal((await browser.refresh()).status, 200);
  assert.equal((await phone.refresh()).status, 401);
  assert.equal((await app.client().login(user.email)).status, 401);
  assert.equal((await app.client().login(user.email, { password: NEW_PASSWORD })).status, 200);
});

test('this device stays signed in even after another device uses its old session', async () => {
  const { browser: laptop, user } = await app.signedIn();
  const phone = app.client();
  await phone.login(user.email);
  await change(laptop);
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  assert.equal((await phone.refresh()).status, 401);
  assert.equal((await laptop.refresh()).status, 200, 'the laptop must stay signed in');
});

test('a token stolen before the password change cannot end the new session either', async () => {
  const { browser: laptop, user } = await app.signedIn();
  const thief = app.client();
  thief.cookie = laptop.cookie;
  await laptop.refresh(); // the stolen token is now an already used one
  await change(laptop);
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  assert.equal((await thief.refresh()).status, 401);
  assert.equal((await laptop.refresh()).status, 200, 'the laptop must stay signed in');
});

test('changing the password keeps the "Stay signed in" choice of this device', async () => {
  const kept = await app.signedIn({ remember: true });
  const session = await app.signedIn({ remember: false });
  await change(kept.browser);
  await change(session.browser);
  assert.match(kept.browser.setCookie, /Max-Age/i);
  assert.doesNotMatch(session.browser.setCookie, /Max-Age|Expires/i);
});

test('changing the password needs the right current password and a strong new one', async () => {
  const { browser, user } = await app.signedIn();
  const wrong = await change(browser, 'Wrong1234');
  assert.deepEqual([wrong.status, wrong.body.code], [401, 'wrong_password'], 'the code tells it apart from an expired session');
  assert.equal((await change(browser, PASSWORD, 'weak')).status, 400);
  assert.equal((await change(browser, { length: 9 })).status, 400);
  assert.equal((await app.client().login(user.email)).status, 200, 'the password did not change');
});

test('a reset link sent before the change stops working', async () => {
  const { browser, user } = await app.signedIn();
  await browser.post('/api/auth/password-link');
  const { token } = app.emailsTo(user.email).at(-1);
  await change(browser);
  const res = await app.client().post('/api/auth/reset-password', { token, newPassword: 'Another123' });
  assert.equal(res.status, 400);
  assert.equal((await app.client().login(user.email, { password: NEW_PASSWORD })).status, 200, 'the new password stays');
});

test('a failed change does not cancel the reset link, and a change does not cancel a verification link', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  await browser.post('/api/auth/resend-verification');
  const verify = app.emailsTo(user.email).at(-1).token;
  await app.client().post('/api/auth/forgot-password', { email: user.email });
  const reset = app.emailsTo(user.email).at(-1).token;

  assert.equal((await change(browser, 'Wrong1234')).status, 401);
  const used = await app.client().post('/api/auth/reset-password', { token: reset, newPassword: 'Another123' });
  assert.equal(used.status, 200);

  await app.query('update users set email_verified_at = null where id = $1', [user.id]); // the reset verified it
  const again = app.client();
  await again.login(user.email, { password: 'Another123' });
  assert.equal((await change(again, 'Another123')).status, 200);
  assert.deepEqual((await app.client().post('/api/auth/verify-email', { token: verify, password: NEW_PASSWORD })).body, { ok: true });
});

// ---------- Temporary password ----------
test('the temporary password can be changed, which clears the "must change" mark', async () => {
  const { browser } = await app.signedIn({ mustChangePassword: true });
  assert.equal((await browser.get('/api/auth/me')).body.user.mustChangePassword, true);
  const res = await change(browser);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.mustChangePassword, false);
  assert.equal((await browser.get('/api/devices')).status, 200);
});

test('with a temporary password the API allows nothing but changing it', async () => {
  const { browser } = await app.signedIn({ role: 'admin', mustChangePassword: true });
  for (const url of ['/api/devices', '/api/admin/devices', '/api/admin/users']) {
    assert.equal((await browser.get(url)).status, 403, url);
  }
});

test('the temporary password cannot be kept by "changing" it to itself', async () => {
  const { browser } = await app.signedIn({ mustChangePassword: true });
  const res = await change(browser, PASSWORD, PASSWORD);
  assert.equal(res.status, 422);
  assert.match(res.body.error, /different from the temporary one/);
  assert.equal((await browser.get('/api/auth/me')).body.user.mustChangePassword, true);
  assert.equal((await browser.get('/api/devices')).status, 403, 'still blocked');
  assert.equal((await change(browser)).status, 200, 'a different password works');
});

// ---------- Profile ----------
test('saving the profile cleans the name and finishes the one-time step', async () => {
  const { browser } = await app.signedIn();
  const res = await browser.post('/api/auth/profile', { displayName: '  Ana \n  Cruz ', timeZone: 'Asia/Manila', avatar: 'a7' });
  assert.equal(res.status, 200);
  const { user } = (await browser.get('/api/auth/me')).body;
  assert.deepEqual([user.displayName, user.timeZone, user.avatar, user.profileDone], ['Ana Cruz', 'Asia/Manila', 'a7', true]);
});

test('only the fields that are sent change, and empty ones are cleared', async () => {
  const { browser } = await app.signedIn();
  await browser.post('/api/auth/profile', { displayName: 'Ana', timeZone: 'UTC', avatar: 'a2' });
  let { user } = (await browser.post('/api/auth/profile', { displayName: 'Bea' })).body;
  assert.deepEqual([user.displayName, user.timeZone, user.avatar], ['Bea', 'UTC', 'a2']);
  user = (await browser.post('/api/auth/profile', { displayName: '', timeZone: '' })).body.user;
  assert.deepEqual([user.displayName, user.timeZone, user.avatar], [null, null, 'a2']);
});

test('skipping the step finishes it and ignores the other fields', async () => {
  const { browser } = await app.signedIn();
  const { user } = (await browser.post('/api/auth/profile', { skip: true, displayName: 'Ignored' })).body;
  assert.deepEqual([user.profileDone, user.displayName], [true, null]);
});

test('the profile refuses values that are not allowed', async () => {
  const { browser } = await app.signedIn();
  const bad = [
    { displayName: 'x'.repeat(41) }, { displayName: '<b>Ana</b>' }, { displayName: 'a\u0000b' }, { displayName: 5 },
    { timeZone: 'Mars/Base' }, { timeZone: 5 }, { avatar: 'a13' }, { avatar: '<svg>' }, { avatar: null },
  ];
  for (const body of bad) assert.equal((await browser.post('/api/auth/profile', body)).status, 400, JSON.stringify(body));
  assert.equal((await browser.post('/api/auth/profile', { displayName: '😀'.repeat(40) })).status, 200, '40 emoji are 40 characters');
});

test('the profile cannot change the role, the email or another account', async () => {
  const other = await app.createUser();
  const { browser, user } = await app.signedIn();
  await browser.post('/api/auth/profile', { id: other.id, role: 'admin', email: 'new@example.com', emailVerified: true, displayName: 'Me' });
  const { rows } = await app.query('select id, role, email, display_name from users where id = any($1::bigint[]) order by id', [
    [other.id, user.id],
  ]);
  assert.deepEqual(rows.map((r) => [r.role, r.email, r.display_name]), [
    ['user', other.email, null],
    ['user', user.email, 'Me'],
  ]);
});

// ---------- Welcome tour ----------
test('the welcome tour is saved per account, and only true or false is accepted', async () => {
  const { browser } = await app.signedIn();
  const other = await app.signedIn();
  const hiddenFor = async (b) => (await b.get('/api/auth/me')).body.user.onboardingHidden;
  assert.equal(await hiddenFor(browser), false);
  await browser.post('/api/auth/onboarding', { hidden: true });
  assert.deepEqual([await hiddenFor(browser), await hiddenFor(other.browser)], [true, false]);
  await browser.post('/api/auth/onboarding', { hidden: false });
  assert.equal(await hiddenFor(browser), false);
  for (const hidden of ['true', 1, null, undefined]) {
    assert.equal((await browser.post('/api/auth/onboarding', { hidden })).status, 400);
  }
});
