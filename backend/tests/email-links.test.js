// Links sent by email: verification, password reset, and the password link on the Profile page
const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());
afterEach(() => Object.assign(app.gmail, { fail: false, delayMs: 0 }));

const NEW_PASSWORD = 'Newpass123';
const lastMail = (user) => app.emailsTo(user.email).at(-1);
const passCooldown = (user) => app.age('email_tokens', 'created_at', 'user_id = $1', [user.id], 61);
const expire = (user) => app.age('email_tokens', 'expires_at', 'user_id = $1', [user.id], 25 * 60 * 60);

// Sends a request that emails a link, and returns the token in that link
async function resetToken(user) {
  const res = await app.client().post('/api/auth/forgot-password', { email: user.email });
  assert.equal(res.status, 200);
  return lastMail(user).token;
}
async function verifyToken(browser, user) {
  assert.equal((await browser.post('/api/auth/resend-verification')).status, 200);
  return lastMail(user).token;
}

// ---------- Verification ----------
test('the verification link verifies the address, and opening it twice is fine', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  const token = await verifyToken(browser, user);
  const visitor = app.client(); // the link may be opened on another device
  const first = await visitor.post('/api/auth/verify-email', { token, password: PASSWORD });
  assert.deepEqual([first.status, first.body], [200, { ok: true }]);
  assert.equal((await browser.get('/api/auth/me')).body.user.emailVerified, true);
  const second = await visitor.post('/api/auth/verify-email', { token });
  assert.deepEqual([second.status, second.body.alreadyVerified], [200, true]);
});

test('the verification link alone is not enough: it asks for the password of the account', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  const token = await verifyToken(browser, user);
  const visitor = app.client();
  const open = (password) => visitor.post('/api/auth/verify-email', { token, password });
  for (const [password, code] of [[undefined, 'password_required'], ['', 'password_required'], [5, 'password_required'], ['Wrong1234', 'wrong_password']]) {
    const res = await open(password);
    assert.deepEqual([res.status, res.body.code], [403, code], String(password));
  }
  assert.equal((await browser.get('/api/auth/me')).body.user.emailVerified, false);
  assert.equal((await open(PASSWORD)).status, 200, 'wrong tries do not use up the link');
});

test('someone signed in as that account does not need the password; someone signed in as another does', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  const token = await verifyToken(browser, user);
  const other = await app.signedIn();
  const asOther = await other.browser.post('/api/auth/verify-email', { token });
  assert.deepEqual([asOther.status, asOther.body.code], [403, 'password_required']);
  const forged = app.client();
  forged.token = `${browser.token.slice(0, -4)}AAAA`;
  assert.equal((await forged.post('/api/auth/verify-email', { token })).status, 403);
  assert.deepEqual((await browser.post('/api/auth/verify-email', { token })).body, { ok: true });
});

test('a stranger who signed up with the address of someone else does not get a verified account', async () => {
  const email = 'victim@example.com';
  const stranger = app.client();
  await stranger.post('/api/auth/signup', { email, password: 'Stranger123' });
  await stranger.login(email, { password: 'Stranger123' });
  const owner = app.client();
  const { token } = app.emailsTo(email).at(-1);
  assert.equal((await owner.post('/api/auth/verify-email', { token })).status, 403, 'the owner clicks the link');
  assert.equal((await stranger.get('/api/auth/me')).body.user.emailVerified, false);

  // The owner takes the address over with "Forgot password"
  await owner.post('/api/auth/forgot-password', { email });
  const reset = { token: app.emailsTo(email).at(-1).token, newPassword: NEW_PASSWORD };
  assert.equal((await owner.post('/api/auth/reset-password', reset)).status, 200);
  assert.equal((await stranger.refresh()).status, 401);
  assert.equal((await app.client().login(email, { password: 'Stranger123' })).status, 401);
  assert.equal((await owner.login(email, { password: NEW_PASSWORD })).body.user.emailVerified, true);
  const late = await app.client().post('/api/auth/verify-email', { token });
  assert.equal(late.body.alreadyVerified, true, 'the old link has nothing left to do');
});

test('guessing the password on a verification link is stopped after 20 tries', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  const token = await verifyToken(browser, user);
  const visitor = app.client();
  for (let i = 0; i < 20; i += 1) {
    assert.equal((await visitor.post('/api/auth/verify-email', { token, password: 'Wrong1234' })).status, 403);
  }
  assert.equal((await visitor.post('/api/auth/verify-email', { token, password: PASSWORD })).status, 429);
});

test('only the hash of a link token is stored', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  const token = await verifyToken(browser, user);
  const { rows } = await app.query('select token_hash from email_tokens where user_id = $1', [user.id]);
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].token_hash, token);
});

test('verification refuses malformed, unknown, expired and replaced links', async () => {
  const visitor = app.client();
  for (const token of [undefined, '', 'abc', 'f'.repeat(64), ['f'.repeat(64)], { a: 1 }]) {
    assert.equal((await visitor.post('/api/auth/verify-email', { token })).status, 400);
  }
  const { browser, user } = await app.signedIn({ verified: false });
  const replaced = await verifyToken(browser, user);
  await passCooldown(user);
  const current = await verifyToken(browser, user);
  assert.equal((await visitor.post('/api/auth/verify-email', { token: replaced })).status, 400);
  await expire(user);
  assert.equal((await visitor.post('/api/auth/verify-email', { token: current })).status, 400);
  assert.equal((await browser.get('/api/auth/me')).body.user.emailVerified, false);
});

test('a reset link cannot verify, and a verification link cannot reset', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  const verify = await verifyToken(browser, user);
  const reset = await resetToken(user);
  const visitor = app.client();
  assert.equal((await visitor.post('/api/auth/verify-email', { token: reset })).status, 400);
  assert.equal((await visitor.post('/api/auth/reset-password', { token: verify, newPassword: NEW_PASSWORD })).status, 400);
});

test('"Resend email" allows one email a minute and does nothing for a verified address', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  await verifyToken(browser, user);
  const again = await browser.post('/api/auth/resend-verification');
  assert.equal(again.status, 429);
  assert.ok(again.body.retryAfterSeconds > 0 && again.body.retryAfterSeconds <= 60);
  assert.equal(app.emailsTo(user.email).length, 1);

  const verified = await app.signedIn();
  assert.equal((await verified.browser.post('/api/auth/resend-verification')).body.alreadyVerified, true);
  assert.equal(app.emailsTo(verified.user.email).length, 0);
});

// ---------- Forgot and reset password ----------
test('the reset link sets a new password, works once and signs out every device', async () => {
  const { browser, user } = await app.signedIn({ remember: true });
  const token = await resetToken(user);
  const visitor = app.client();
  assert.equal((await visitor.post('/api/auth/reset-password', { token, newPassword: NEW_PASSWORD })).status, 200);
  assert.equal(visitor.cookie, null, 'resetting does not sign in');
  assert.equal((await browser.refresh()).status, 401);
  assert.equal((await app.client().login(user.email)).status, 401, 'the old password stops working');
  assert.equal((await app.client().login(user.email, { password: NEW_PASSWORD })).status, 200);
  assert.equal((await visitor.post('/api/auth/reset-password', { token, newPassword: 'Another123' })).status, 400);
});

test('a weak new password does not use up the reset link', async () => {
  const user = await app.createUser();
  const token = await resetToken(user);
  const visitor = app.client();
  assert.equal((await visitor.post('/api/auth/reset-password', { token, newPassword: 'weak' })).status, 400);
  assert.equal((await visitor.post('/api/auth/reset-password', { token, newPassword: NEW_PASSWORD })).status, 200);
});

test('a reset link cannot set the temporary password again, and is not used up by trying', async () => {
  const user = await app.createUser({ mustChangePassword: true });
  const token = await resetToken(user);
  const reset = (newPassword) => app.client().post('/api/auth/reset-password', { token, newPassword });
  const same = await reset(PASSWORD);
  assert.equal(same.status, 422);
  assert.match(same.body.error, /different from the temporary one/);
  assert.equal((await reset(NEW_PASSWORD)).status, 200);
});

test('reset refuses unknown, expired and replaced links', async () => {
  const user = await app.createUser();
  const visitor = app.client();
  const reset = (token) => visitor.post('/api/auth/reset-password', { token, newPassword: NEW_PASSWORD });
  assert.equal((await reset('f'.repeat(64))).status, 400);
  const replaced = await resetToken(user);
  await passCooldown(user);
  const current = await resetToken(user);
  assert.equal((await reset(replaced)).status, 400);
  await expire(user);
  assert.equal((await reset(current)).status, 400);
  assert.equal((await app.client().login(user.email)).status, 200, 'the password did not change');
});

test('the same reset link used twice at the same moment works only once', async () => {
  const user = await app.createUser();
  const token = await resetToken(user);
  const results = await Promise.all(
    ['First1234', 'Second1234'].map((newPassword) => app.client().post('/api/auth/reset-password', { token, newPassword }))
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
});

test('forgot password gives the same reply for a known and an unknown address', async () => {
  const user = await app.createUser();
  const known = await app.client().post('/api/auth/forgot-password', { email: user.email });
  const waiting = await app.client().post('/api/auth/forgot-password', { email: user.email });
  const unknown = await app.client().post('/api/auth/forgot-password', { email: 'nobody@example.com' });
  app.gmail.fail = true;
  const failed = await app.client().post('/api/auth/forgot-password', { email: (await app.createUser()).email });
  for (const res of [waiting, unknown, failed]) assert.deepEqual([res.status, res.body], [known.status, known.body]);
  assert.equal(app.emailsTo(user.email).length, 1, 'one email a minute');
});

// Gmail takes a moment. Waiting for it only when there is something to send would show who has an account.
test('forgot password takes as long for an unknown address as for a known one', async () => {
  app.gmail.delayMs = 600;
  const user = await app.createUser();
  const known = await app.client().post('/api/auth/forgot-password', { email: user.email });
  const unknown = await app.client().post('/api/auth/forgot-password', { email: 'nobody@example.com' });
  assert.ok(known.ms - unknown.ms < 300, `known ${Math.round(known.ms)} ms, unknown ${Math.round(unknown.ms)} ms`);
  assert.equal(app.emailsTo(user.email).length, 1, 'the email is still sent');
});

test('sign up takes as long for a taken address as for a new one, also when tried twice', async () => {
  app.gmail.delayMs = 600;
  const user = await app.createUser();
  const signUp = (email) => app.client().post('/api/auth/signup', { email, password: PASSWORD });
  const results = [await signUp('brand-new@example.com'), await signUp(user.email), await signUp(user.email)];
  const times = results.map((r) => Math.round(r.ms));
  assert.ok(Math.max(...times) - Math.min(...times) < 300, `new, taken, taken again: ${times.join(', ')} ms`);
  assert.ok(app.emailsTo('brand-new@example.com')[0].token, 'the verification link is still sent');
  assert.equal(app.emailsTo(user.email).length, 1);
});

test('after signing in again, an old device cannot end the new session (reset)', async () => {
  const { browser: oldPhone, user } = await app.signedIn({ remember: true });
  const token = await resetToken(user);
  await app.client().post('/api/auth/reset-password', { token, newPassword: NEW_PASSWORD });
  const laptop = app.client();
  await laptop.login(user.email, { password: NEW_PASSWORD });
  await app.age('refresh_tokens', 'revoked_at', 'user_id = $1', [user.id], 60);
  assert.equal((await oldPhone.refresh()).status, 401);
  assert.equal((await laptop.refresh()).status, 200, 'the laptop must stay signed in');
});

// ---------- Password link (Profile page) ----------
test('the password link goes to the saved address and opens the normal reset', async () => {
  const { browser, user } = await app.signedIn();
  const res = await browser.post('/api/auth/password-link', { email: 'someone-else@example.com' });
  assert.equal(res.status, 200);
  assert.equal(app.emailsTo('someone-else@example.com').length, 0, 'an address in the request is ignored');
  const mail = lastMail(user);
  assert.match(mail.text, /\/reset-password\?token=/);
  assert.ok(!res.text.includes(mail.token), 'the token is only in the email');
  const reset = await app.client().post('/api/auth/reset-password', { token: mail.token, newPassword: NEW_PASSWORD });
  assert.equal(reset.status, 200);
  assert.equal((await browser.refresh()).status, 401);
});

test('the password link needs a sign-in, a verified email and no temporary password', async () => {
  assert.equal((await app.client().post('/api/auth/password-link')).status, 401);
  const unverified = await app.signedIn({ verified: false });
  assert.equal((await unverified.browser.post('/api/auth/password-link')).status, 400);
  const temporary = await app.signedIn({ mustChangePassword: true });
  assert.equal((await temporary.browser.post('/api/auth/password-link')).status, 403);
  for (const { user } of [unverified, temporary]) assert.equal(app.emailsTo(user.email).length, 0);
});

test('the password link and "Forgot password" share the one-a-minute limit', async () => {
  const { browser, user } = await app.signedIn();
  await resetToken(user);
  const res = await browser.post('/api/auth/password-link');
  assert.equal(res.status, 429);
  assert.ok(res.body.retryAfterSeconds > 0);
  assert.equal(app.emailsTo(user.email).length, 1);
});

// ---------- When Gmail fails (for example an expired Google token) ----------
test('a failed email is reported, and its details stay in the log', async () => {
  app.gmail.fail = true;
  const verified = await app.signedIn();
  const link = await verified.browser.post('/api/auth/password-link');
  const unverified = await app.signedIn({ verified: false });
  const resend = await unverified.browser.post('/api/auth/resend-verification');
  for (const res of [link, resend]) {
    assert.equal(res.status, 502);
    assert.doesNotMatch(res.text, /gmail|google|UNAVAILABLE/i);
  }
  const signup = await app.client().post('/api/auth/signup', { email: 'nomail@example.com', password: PASSWORD });
  assert.equal(signup.status, 201, 'the account is still created');
});

for (const [name, url, verified] of [
  ['"Email me a link"', '/api/auth/password-link', true],
  ['"Forgot password"', '/api/auth/forgot-password', true],
  ['"Resend email"', '/api/auth/resend-verification', false],
]) {
  test(`${name}: after a failed email the older link still works, and trying again works at once`, async () => {
    const { browser, user } = await app.signedIn({ verified });
    const ask = () => browser.post(url, { email: user.email });
    await ask();
    const older = lastMail(user).token;
    await passCooldown(user);

    app.gmail.fail = true;
    await ask();
    const { rows } = await app.query('select 1 from email_tokens where user_id = $1 and used_at is null', [user.id]);
    assert.equal(rows.length, 1, 'only the older link is left');

    app.gmail.fail = false;
    assert.equal((await ask()).status, 200);
    assert.equal(app.emailsTo(user.email).length, 2, 'the second try sent an email without waiting a minute');
    assert.notEqual(lastMail(user).token, older);

    // Now that a newer link has arrived, the older one is cancelled
    const open = (token) =>
      verified
        ? app.client().post('/api/auth/reset-password', { token, newPassword: NEW_PASSWORD })
        : app.client().post('/api/auth/verify-email', { token, password: PASSWORD });
    assert.equal((await open(older)).status, 400);
    assert.equal((await open(lastMail(user).token)).status, 200);
  });
}

test('after a failed email the older link can still be used', async () => {
  const { browser, user } = await app.signedIn();
  const token = await resetToken(user);
  await passCooldown(user);
  app.gmail.fail = true;
  assert.equal((await browser.post('/api/auth/password-link')).status, 502);
  assert.equal((await app.client().post('/api/auth/reset-password', { token, newPassword: NEW_PASSWORD })).status, 200);
});

test('no link token or password is ever written to the log', () => {
  const log = app.logs.join('\n');
  const tokens = app.outbox.map((mail) => mail.token).filter(Boolean);
  assert.ok(tokens.length > 5);
  for (const secret of [...tokens, PASSWORD, NEW_PASSWORD]) assert.ok(!log.includes(secret));
});
