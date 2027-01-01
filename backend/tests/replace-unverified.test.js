// Signing up with an address whose account was never verified replaces that account, so the real owner of an
// address can always take it over. Every other account is left alone.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());

const OWNER_PASSWORD = 'Owner1234';
const signUp = (email, password = OWNER_PASSWORD, browser = app.client()) => browser.post('/api/auth/signup', { email, password });
const accounts = async (email) => (await app.query('select * from users where lower(email) = $1', [email])).rows;
const verify = (token, password) => app.client().post('/api/auth/verify-email', { token, password });

test('the real owner signs up and replaces the account a stranger made with their address', async () => {
  const email = 'owner@example.com';
  const stranger = app.client();
  await signUp(email, 'Stranger123', stranger);
  await stranger.login(email, { password: 'Stranger123' });
  await stranger.post('/api/auth/profile', { displayName: 'Stranger' });
  const oldLink = app.emailsTo(email).at(-1).token;

  assert.equal((await signUp(email)).status, 201);
  assert.equal((await accounts(email)).length, 1);
  const newLink = app.emailsTo(email).at(-1).token;
  assert.ok(newLink && newLink !== oldLink, 'a new verification link was sent');

  // The stranger is out at once: page, session and password
  assert.equal((await stranger.get('/api/auth/me')).status, 401);
  assert.equal((await stranger.post('/api/auth/profile', { displayName: 'Still here' })).status, 401);
  assert.equal((await stranger.refresh()).status, 401);
  assert.equal((await app.client().login(email, { password: 'Stranger123' })).status, 401);

  // The owner starts with a clean account, and only the new link with the new password verifies it
  const { user } = (await app.client().login(email, { password: OWNER_PASSWORD })).body;
  assert.deepEqual([user.displayName, user.profileDone, user.emailVerified], [null, false, false]);
  assert.equal((await verify(oldLink, 'Stranger123')).status, 400);
  assert.equal((await verify(newLink, 'Stranger123')).status, 403);
  assert.equal((await verify(newLink, OWNER_PASSWORD)).status, 200);
});

test('someone who signs up again right away, for example after a typing mistake, gets a working link', async () => {
  const email = 'typo@example.com';
  await signUp(email, 'Mistake123');
  await signUp(email);
  assert.equal(app.emailsTo(email).length, 2);
  assert.equal((await verify(app.emailsTo(email).at(-1).token, OWNER_PASSWORD)).status, 200);
});

test('once the address is verified the account cannot be replaced', async () => {
  const email = 'safe@example.com';
  await signUp(email);
  await verify(app.emailsTo(email).at(-1).token, OWNER_PASSWORD);
  const [account] = await accounts(email);
  assert.equal((await signUp(email, 'Stranger123')).status, 201);
  assert.deepEqual(await accounts(email), [account]);
  assert.match(app.emailsTo(email).at(-1).subject, /already have/);
});

test('an unverified account that is an admin, has a temporary password or owns a device is never replaced', async () => {
  const admin = await app.createUser({ verified: false, role: 'admin' });
  const temporary = await app.createUser({ verified: false, mustChangePassword: true });
  const withDevice = await app.createUser({ verified: false });
  await app.createDevice('NH3-KEEP', { owner: withDevice });
  for (const user of [admin, temporary, withDevice]) {
    assert.equal((await signUp(user.email, 'Stranger123')).status, 201);
    assert.deepEqual(await accounts(user.email), [user]);
  }
});

test('the reply does not show whether the address is new, unverified or verified', async () => {
  const unverified = await app.createUser({ verified: false });
  const verified = await app.createUser();
  const replies = [];
  for (const email of ['never-seen@example.com', unverified.email, verified.email]) {
    const { status, body } = await signUp(email);
    replies.push({ status, body: { ...body, email: 'same' } });
  }
  assert.deepEqual(replies[1], replies[0]);
  assert.deepEqual(replies[2], replies[0]);
});

test('two sign-ups with one address at the same moment leave one account', async () => {
  const email = 'race@example.com';
  await app.createUser({ email, verified: false });
  const results = await Promise.all([signUp(email, 'First1234'), signUp(email, 'Second1234')]);
  assert.deepEqual(results.map((r) => r.status), [201, 201]);
  assert.equal((await accounts(email)).length, 1);
});

test('one address gets at most 5 verification emails in 15 minutes, however often someone signs up with it', async () => {
  const email = 'flooded@example.com';
  for (let i = 0; i < 7; i += 1) assert.equal((await signUp(email, `Password${i}`)).status, 201);
  assert.equal(app.emailsTo(email).length, 5);
  const browser = app.client();
  assert.equal((await browser.login(email, { password: 'Password6' })).status, 200, 'the last sign-up still counts');
  assert.equal((await browser.post('/api/auth/resend-verification')).status, 429);
  assert.equal(app.emailsTo(email).length, 5);
  assert.equal((await browser.post('/api/auth/forgot-password', { email })).status, 200);
  assert.match(app.emailsTo(email).at(-1).subject, /Reset/, '"Forgot password" still works');
});
