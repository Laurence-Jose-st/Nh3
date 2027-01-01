// The script that creates the first admin
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { prepareSeedScript, BACKEND } = require('./helpers/backend');

let seed;
before(async () => (seed = await prepareSeedScript()));
after(() => seed.stop());

const count = async () => (await seed.query('select 1 from users')).rowCount;

test('refuses a bad email and a password under 12 characters', async () => {
  for (const env of [
    { ADMIN_EMAIL: 'boss', ADMIN_PASSWORD: 'long-enough-123' },
    { ADMIN_EMAIL: 'boss@example.com', ADMIN_PASSWORD: 'short-12345' },
    { ADMIN_EMAIL: 'boss@example.com' },
  ]) {
    assert.equal((await seed.run(env)).failed, true);
  }
  assert.equal(await count(), 0);
});

test('refuses the example password from .env.example', { todo: 'finding 3' }, async () => {
  const example = fs.readFileSync(path.join(BACKEND, '.env.example'), 'utf8').match(/^ADMIN_PASSWORD=(.*)$/m)[1].trim();
  const result = await seed.run({ ADMIN_EMAIL: 'example@example.com', ADMIN_PASSWORD: example });
  await seed.query("delete from users where email = 'example@example.com'");
  assert.equal(result.failed, true);
});

test('creates a verified admin who must change the password, and never prints it', async () => {
  const password = 'first-password-1';
  const { failed, output } = await seed.run({ ADMIN_EMAIL: 'Boss@Example.com', ADMIN_PASSWORD: password });
  assert.equal(failed, false);
  assert.ok(!output.includes(password));
  const { rows } = await seed.query("select * from users where email = 'boss@example.com'");
  assert.deepEqual([rows[0].role, rows[0].must_change_password, Boolean(rows[0].email_verified_at)], ['admin', true, true]);
  assert.match(rows[0].password_hash, /^\$2[aby]\$12\$/);
});

test('running it again changes nothing, and never promotes an existing user', async () => {
  await seed.query("insert into users (email, password_hash) values ('user@example.com', 'x')");
  await seed.run({ ADMIN_EMAIL: 'boss@example.com', ADMIN_PASSWORD: 'second-password-2' });
  await seed.run({ ADMIN_EMAIL: 'user@example.com', ADMIN_PASSWORD: 'second-password-2' });
  const { rows } = await seed.query('select email, role, password_hash from users order by id');
  assert.deepEqual(rows.map((r) => [r.email, r.role]), [['boss@example.com', 'admin'], ['user@example.com', 'user']]);
  assert.equal(rows[1].password_hash, 'x');
});
