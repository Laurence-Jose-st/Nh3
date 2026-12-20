// Creates the first admin account. Run once per environment from the backend folder:
//   npm run seed:admin
//
// Reads ADMIN_USERNAME and ADMIN_PASSWORD from the environment (backend/.env or your shell).
// The password is never printed. Remove ADMIN_PASSWORD from .env after seeding.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const db = require('../db');

const BCRYPT_ROUNDS = 12;

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function main() {
  const username = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    return fail('ADMIN_USERNAME must be 3 to 30 characters: letters, numbers, or underscores.');
  }
  if (password.length < 12 || Buffer.byteLength(password) > 72) {
    return fail('ADMIN_PASSWORD must be at least 12 characters (and at most 72 bytes).');
  }

  const existing = await db.query('select id, role from users where username = $1', [username]);
  if (existing.rowCount > 0) {
    // Safe to run twice: an existing account is never changed or promoted.
    console.log(`User "${username}" already exists (role: ${existing.rows[0].role}). Nothing changed.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await db.query(
    `insert into users (username, password_hash, role, must_change_password)
     values ($1, $2, 'admin', true)`,
    [username, passwordHash]
  );
  console.log(`Admin "${username}" created. Log in and change the password right away.`);
  console.log('Now remove ADMIN_PASSWORD from your .env file.');
}

main()
  .catch((err) => fail(`Seed failed: ${err.message}`))
  .finally(() => db.close());
