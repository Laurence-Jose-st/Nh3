const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const db = require('./db');
const { validTimeZone } = require('./timeZones');
const mailer = require('./mailer');

if (!process.env.JWT_SECRET) {
  throw new Error('Missing JWT_SECRET in backend/.env');
}

// ---------- Settings ----------
const ACCESS_TTL = process.env.ACCESS_TOKEN_TTL || '15m'; // short-lived, kept in browser memory
// "Stay signed in on this device" ticked: the cookie lasts this many days (counted from the last visit).
const REMEMBER_DAYS = Number(process.env.REFRESH_TOKEN_DAYS) || 30;
// Not ticked: a session cookie (gone when the browser closes) and a server limit of this many hours.
const SESSION_HOURS = Number(process.env.SESSION_TOKEN_HOURS) || 24;
const BCRYPT_ROUNDS = 12;
const COOKIE_NAME = 'refresh_token';
// Tokens are signed with one fixed algorithm and tied to this app, so a token made for
// something else (or signed a different way) is rejected.
const JWT_ALGORITHM = 'HS256';
const JWT_ISSUER = process.env.JWT_ISSUER || 'iot-sensor-dashboard';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'iot-sensor-dashboard-web';

const isProd = process.env.NODE_ENV === 'production';
// 'lax' works when the website and API share a site (for example app.example.com and api.example.com).
// Use 'none' only when they are on different sites; it requires HTTPS.
const sameSite = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();

const clearCookieOptions = {
  httpOnly: true,
  secure: isProd || sameSite === 'none',
  sameSite,
  path: '/api/auth', // the browser only sends this cookie to the auth routes
};
// A remembered session gets a cookie with an age. Without it the browser drops the cookie when it closes.
function cookieOptionsFor(remember) {
  return remember ? { ...clearCookieOptions, maxAge: REMEMBER_DAYS * 24 * 60 * 60 * 1000 } : { ...clearCookieOptions };
}

// One @, no spaces, a dot in the domain. Real proof is the verification email, so this only catches typos.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VERIFY_HOURS = 24;
const RESET_HOURS = 1;
const RESEND_COOLDOWN_SECONDS = 60;
// Where the links in emails point. Set APP_URL to the website address (for example https://amonha.vercel.app).
const APP_URL = (process.env.APP_URL || (process.env.FRONTEND_ORIGIN || '').split(',')[0] || 'http://localhost:5173')
  .trim()
  .replace(/\/+$/, '');
// Used so a login for an unknown email takes as long as a real one.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

// ---------- Helpers ----------
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const PASSWORD_RULE = 'at least 8 characters, including a letter and a number';

function validPassword(password) {
  // bcrypt only uses the first 72 bytes, so longer passwords are rejected
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    Buffer.byteLength(password) <= 72 &&
    /\p{L}/u.test(password) &&
    /\d/.test(password)
  );
}

// A temporary password must really be replaced: choosing the same one again would only lift the block.
// Answered with 422, because the website explains a 400 as a weak password or a broken link.
const SAME_PASSWORD = { error: 'Choose a password that is different from the temporary one.' };
async function keepsTemporaryPassword(user, newPassword) {
  return user.must_change_password && (await bcrypt.compare(newPassword, user.password_hash));
}

// Lower case, no spaces around it. Returns '' when it is not a usable address.
function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : '';
}

// Default profile pictures: 12 faces, stored as the keys a1 to a12
const AVATAR_COUNT = 12;
const AVATAR_KEYS = Array.from({ length: AVATAR_COUNT }, (_, i) => `a${i + 1}`);
// An account that has not chosen one gets a steady default from its id, so it never changes by itself
function defaultAvatar(id) {
  return AVATAR_KEYS[Number(id) % AVATAR_COUNT];
}

function publicUser(row) {
  return {
    id: String(row.id),
    email: row.email,
    emailVerified: Boolean(row.email_verified_at),
    role: row.role,
    mustChangePassword: row.must_change_password,
    displayName: row.display_name || null,
    timeZone: row.time_zone || null,
    avatar: row.avatar || defaultAvatar(row.id),
    // true once the one-time profile step was saved or skipped
    profileDone: Boolean(row.profile_done_at),
    // true when the person hid the Getting started checklist
    onboardingHidden: Boolean(row.onboarding_hidden_at),
    // when the account was created (shown as "Date joined" on the Profile page)
    createdAt: row.created_at || null,
  };
}

const USER_COLUMNS =
  'id, email, email_verified_at, role, must_change_password, display_name, time_zone, avatar, profile_done_at, onboarding_hidden_at, created_at';

// ---------- Links sent by email ----------
const LINKS = {
  verify: { hours: VERIFY_HOURS, page: 'verify-email', email: mailer.verifyEmail },
  reset: { hours: RESET_HOURS, page: 'reset-password', email: mailer.resetEmail },
};

// Makes the unused links of one kind stop working, except the one with this id (if given).
async function cancelLinks(userId, purpose, exceptId = null) {
  await db.query(
    `update email_tokens set used_at = now()
     where user_id = $1 and purpose = $2 and used_at is null and ($3::bigint is null or id <> $3::bigint)`,
    [userId, purpose, exceptId]
  );
}

// Emails a new link. The token is random and shown only inside the email. Only its hash is stored, and each token
// works once. Throws when the email could not be sent: then nothing has changed, so an older link still works and
// the person can try again at once. When it was sent, the new link replaces the older ones.
async function sendLink(user, purpose) {
  const { hours, page, email } = LINKS[purpose];
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
  const { rows } = await db.query(
    'insert into email_tokens (user_id, purpose, token_hash, expires_at) values ($1, $2, $3, $4) returning id',
    [user.id, purpose, sha256(token), expiresAt.toISOString()]
  );
  try {
    await mailer.sendMail(email(user.email, `${APP_URL}/${page}?token=${token}`));
  } catch (err) {
    await db.query('delete from email_tokens where id = $1', [rows[0].id]);
    throw err;
  }
  await cancelLinks(user.id, purpose, rows[0].id);
  if (purpose === 'verify') recentVerifyEmails(user.email).push(Date.now());
}

// A new sign-up replaces an unverified account, which also resets the one-minute wait of that account. So the
// verification emails are counted per address too, or repeated sign-ups could flood someone's mailbox.
const MAX_VERIFY_EMAILS = 5;
const VERIFY_EMAILS_WINDOW_MS = 15 * 60 * 1000;
const verifyEmails = new Map(); // address -> times of the emails sent within the window
function recentVerifyEmails(email) {
  const since = Date.now() - VERIFY_EMAILS_WINDOW_MS;
  for (const [key, times] of verifyEmails) {
    const recent = times.filter((at) => at > since);
    if (recent.length > 0) verifyEmails.set(key, recent);
    else verifyEmails.delete(key);
  }
  if (!verifyEmails.has(email)) verifyEmails.set(email, []);
  return verifyEmails.get(email);
}
const tooManyVerifyEmails = (email) => recentVerifyEmails(email).length >= MAX_VERIFY_EMAILS;

// Seconds left before another email of this kind may be sent to this user (0 = allowed now).
async function cooldownLeft(userId, purpose) {
  const { rows } = await db.query(
    `select greatest(0, ceil(extract(epoch from (created_at + make_interval(secs => $3) - now()))))::int as left
     from email_tokens where user_id = $1 and purpose = $2 order by created_at desc limit 1`,
    [userId, purpose, RESEND_COOLDOWN_SECONDS]
  );
  return rows[0] ? rows[0].left : 0;
}

// Does work after the reply was sent. Sending an email takes a moment, so waiting for it would show from the
// outside whether there was an account to send it to. Problems only go to the log.
const unfinished = new Set();
function afterReply(what, work) {
  const done = work()
    .catch((err) => console.error(`${what} failed:`, err.message))
    .finally(() => unfinished.delete(done));
  unfinished.add(done);
}
// Used when the server stops
const finishWork = () => Promise.all(unfinished);

// Addresses that were just told "you already have an account", so the sign up page cannot be used to spam one inbox.
const recentlyNotified = new Map();
function shouldNotify(email) {
  const now = Date.now();
  for (const [key, at] of recentlyNotified) if (now - at > RESEND_COOLDOWN_SECONDS * 1000) recentlyNotified.delete(key);
  if (recentlyNotified.has(email)) return false;
  recentlyNotified.set(email, now);
  return true;
}

function signAccessToken(user) {
  return jwt.sign(
    // temp: this account still has its temporary password, so requireAuth lets it do nothing but change it
    { role: user.role, email: user.email, ...(user.must_change_password ? { temp: true } : {}) },
    process.env.JWT_SECRET,
    {
      subject: String(user.id),
      expiresIn: ACCESS_TTL,
      algorithm: JWT_ALGORITHM,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

// remember = the person ticked "Stay signed in on this device". The choice is kept each time the session refreshes.
async function issueRefreshToken(res, userId, remember) {
  const token = crypto.randomBytes(48).toString('hex');
  const lifetimeMs = remember ? REMEMBER_DAYS * 24 * 60 * 60 * 1000 : SESSION_HOURS * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + lifetimeMs);
  // Only a hash is stored, so a database leak does not expose usable tokens.
  await db.query(
    'insert into refresh_tokens (user_id, token_hash, expires_at, remember) values ($1, $2, $3, $4)',
    [userId, sha256(token), expiresAt.toISOString(), Boolean(remember)]
  );
  res.cookie(COOKIE_NAME, token, cookieOptionsFor(remember));
}

// Whether the session in this request's cookie was a remembered one (false when there is none)
async function currentSessionRemembered(req) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return false;
  const { rows } = await db.query(
    'select remember from refresh_tokens where token_hash = $1 and revoked_at is null',
    [sha256(token)]
  );
  return rows[0] ? rows[0].remember : false;
}

// Ending a session on purpose sets its expiry to 1970, as a mark. Without it, a device or tab that comes back
// later with its old token would look like a thief, and that would end the user's other sessions too.
// Ends every session of a user (the password changed, or a stolen token was used).
async function endAllSessions(userId) {
  await db.query(
    `update refresh_tokens set revoked_at = coalesce(revoked_at, now()), expires_at = to_timestamp(0)
     where user_id = $1`,
    [userId]
  );
}
const endedOnPurpose = (row) => new Date(row.expires_at).getTime() === 0;

function clearRefreshCookie(res) {
  res.clearCookie(COOKIE_NAME, clearCookieOptions);
}

// Cookie-based routes must be called with this header. A cross-site page cannot add it
// without a CORS preflight, which the backend only allows for your frontend origin.
function requireCsrfHeader(req, res, next) {
  if (req.get('x-requested-with') !== 'fetch') {
    return res.status(403).json({ error: 'Missing required request header' });
  }
  next();
}

// ---------- Middleware used by other routes ----------
// The contents of the access token sent with this request. null = none was sent; throws when it is not valid.
function readAccessToken(req) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return jwt.verify(token, process.env.JWT_SECRET, {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

// For public routes: whether the request comes from someone signed in as this user
function isSignedInAs(req, userId) {
  try {
    const payload = readAccessToken(req);
    return payload !== null && payload.sub === String(userId);
  } catch {
    return false;
  }
}

// Signed in, even with a temporary password. Only for the routes needed to replace that password.
function requireSession(req, res, next) {
  try {
    const payload = readAccessToken(req);
    if (!payload) return res.status(401).json({ error: 'Not logged in' });
    req.user = { id: payload.sub, role: payload.role, email: payload.email, temporaryPassword: payload.temp === true };
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  next();
}

// Signed in, and not with a temporary password. Every other protected route uses this one.
function requireAuth(req, res, next) {
  requireSession(req, res, () => {
    if (req.user.temporaryPassword) {
      return res.status(403).json({ error: 'Change your temporary password first.', code: 'password_change_required' });
    }
    next();
  });
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not logged in' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }
    next();
  };
}

// Blocks actions that need a real, confirmed email address (for example adding a device).
// It asks the database every time, so a user who just verified can go on without signing in again.
async function requireVerified(req, res, next) {
  try {
    const { rows } = await db.query('select email_verified_at from users where id = $1', [req.user.id]);
    if (!rows[0]) return res.status(401).json({ error: 'Account no longer exists' });
    if (!rows[0].email_verified_at) {
      return res
        .status(403)
        .json({ error: 'Verify your email to do this.', code: 'email_not_verified' });
    }
    next();
  } catch (err) {
    console.error('Verification check failed:', err.message);
    res.status(500).json({ error: 'Could not check the account' });
  }
}

// ---------- Rate limits ----------
// Each kind of action has its own counter, so one (saving the profile) never uses up another (signing in).
// Before sign-in the counter is per network address. perUser counts per account instead (it must come after
// requireAuth), so people on the same network do not share it and changing address does not reset it.
function limiter(limit, { perUser = false, ...options } = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' },
    ...(perUser ? { keyGenerator: (req) => `user:${req.user.id}` } : {}),
    ...options,
  });
}
const signUpLimiter = limiter(20);
const signInLimiter = limiter(20, { skipSuccessfulRequests: true }); // only failed tries count
const forgotLimiter = limiter(20);
const linkLimiter = limiter(20); // using a link from an email
const myEmailLimiter = limiter(20, { perUser: true }); // asking for an email while signed in
const passwordLimiter = limiter(20, { perUser: true });
const profileLimiter = limiter(60, { perUser: true });

// ---------- Routes (mounted at /api/auth) ----------
const router = express.Router();

router.post('/signup', signUpLimiter, async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body || {};
    const email = normalizeEmail(rawEmail);
    if (!email) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (!validPassword(password)) {
      return res.status(400).json({ error: `Password must be ${PASSWORD_RULE}` });
    }

    // Hash first in every case, so a new and an existing address take about the same time.
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    // The reply is the same whether the address is new or taken, so nobody can use this page to find out who has an account.
    const reply = { ok: true, email, message: 'Check your email to verify your account.' };

    // An account that was never verified gives way: whoever made it has not shown that the address is theirs.
    // It goes completely (with its sessions and links), so its maker is signed out at once. Admins, temporary
    // passwords and accounts with a device are left alone. This runs for every address, new or taken, so the time
    // the reply takes does not show which it is.
    await db.query(
      `delete from users u
       where lower(u.email) = $1 and u.email_verified_at is null and u.role = 'user' and not u.must_change_password
         and not exists (select 1 from user_devices d where d.user_id = u.id)`,
      [email]
    );

    // The role is never taken from the request: sign up always creates a normal user.
    let user = null;
    try {
      const { rows } = await db.query(
        `insert into users (email, password_hash, role) values ($1, $2, 'user') returning ${USER_COLUMNS}`,
        [email, passwordHash]
      );
      user = rows[0];
    } catch (err) {
      if (err.code !== '23505') throw err;
    }

    res.status(201).json(reply);
    // If this fails the account still exists, and the person can ask for another email after signing in.
    afterReply('Sending the sign up email', async () => {
      if (user) {
        if (!tooManyVerifyEmails(email)) await sendLink(user, 'verify');
      } else if (shouldNotify(email)) {
        await mailer.sendMail(mailer.alreadyRegisteredEmail(email, `${APP_URL}/login`));
      }
    });
  } catch (err) {
    console.error('Signup failed:', err.message);
    res.status(500).json({ error: 'Could not create the account' });
  }
});

router.post('/login', signInLimiter, async (req, res) => {
  try {
    const { email: rawEmail, password, remember } = req.body || {};
    const email = normalizeEmail(rawEmail);
    if (!email || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const { rows } = await db.query(
      `select ${USER_COLUMNS}, password_hash from users where lower(email) = $1`,
      [email]
    );
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) {
      // Same message for both cases so email addresses cannot be guessed
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Only a real true counts; anything else (missing, "true" as text) means "not remembered"
    await issueRefreshToken(res, user.id, remember === true);
    res.json({ accessToken: signAccessToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('Login failed:', err.message);
    res.status(500).json({ error: 'Could not log in' });
  }
});

// The page opened from the verification email sends the token here.
// It is a POST, not a link that does the work when opened, so mail scanners that open links cannot use it up.
// The link shows that the person reads the mailbox, not that they made the account: anyone can sign up with someone
// else's address. So it also takes the password of the account, or being signed in to it.
router.post('/verify-email', linkLimiter, async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
      return res.status(400).json({ error: 'This link is not valid.' });
    }
    const { rows } = await db.query(
      `select t.id, t.user_id, t.used_at, t.expires_at, u.email_verified_at, u.password_hash
       from email_tokens t join users u on u.id = t.user_id
       where t.token_hash = $1 and t.purpose = 'verify'`,
      [sha256(token)]
    );
    const row = rows[0];
    if (!row) return res.status(400).json({ error: 'This link is not valid.' });
    // Opened twice (for example a double click), or verified in another way: say so.
    if (row.email_verified_at) return res.json({ ok: true, alreadyVerified: true });
    if (row.used_at || new Date(row.expires_at) < new Date()) {
      return res.status(400).json({ error: 'This link has expired.' });
    }
    if (!isSignedInAs(req, row.user_id)) {
      if (typeof password !== 'string' || !password) {
        return res.status(403).json({ error: 'Enter the password of this account.', code: 'password_required' });
      }
      if (!(await bcrypt.compare(password, row.password_hash))) {
        return res.status(403).json({ error: 'The password is incorrect.', code: 'wrong_password' });
      }
    }
    const claimed = await db.query(
      'update email_tokens set used_at = now() where id = $1 and used_at is null returning id',
      [row.id]
    );
    if (claimed.rowCount === 0) return res.json({ ok: true, alreadyVerified: true });
    await db.query('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [
      row.user_id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Verify email failed:', err.message);
    res.status(500).json({ error: 'Could not verify the email' });
  }
});

router.post('/resend-verification', requireAuth, myEmailLimiter, async (req, res) => {
  try {
    const { rows } = await db.query(`select ${USER_COLUMNS} from users where id = $1`, [req.user.id]);
    const user = rows[0];
    if (!user) return res.status(401).json({ error: 'Account no longer exists' });
    if (user.email_verified_at) return res.json({ ok: true, alreadyVerified: true });
    if (!user.email) return res.status(400).json({ error: 'This account has no email address.' });

    const wait = await cooldownLeft(user.id, 'verify');
    if (wait > 0) {
      return res
        .status(429)
        .json({ error: `Please wait ${wait} seconds before asking for another email.`, retryAfterSeconds: wait });
    }
    if (tooManyVerifyEmails(user.email)) {
      return res.status(429).json({ error: 'Too many emails were sent to this address. Please try again in 15 minutes.' });
    }
    try {
      await sendLink(user, 'verify');
    } catch (err) {
      console.error('Sending the verification email failed:', err.message);
      return res.status(502).json({ error: 'We could not send the email. Please try again later.' });
    }
    res.json({ ok: true, retryAfterSeconds: RESEND_COOLDOWN_SECONDS });
  } catch (err) {
    console.error('Resend verification failed:', err.message);
    res.status(500).json({ error: 'Could not send the email' });
  }
});

// Always answers the same way, whether or not the address has an account.
router.post('/forgot-password', forgotLimiter, async (req, res) => {
  const reply = { ok: true, message: 'If that email has an account, we sent a link to reset the password.' };
  try {
    const email = normalizeEmail((req.body || {}).email);
    if (!email) return res.status(400).json({ error: 'Enter a valid email address' });

    const { rows } = await db.query(`select ${USER_COLUMNS} from users where lower(email) = $1`, [email]);
    const user = rows[0];
    res.json(reply);
    afterReply('Sending the reset email', async () => {
      if (!user || (await cooldownLeft(user.id, 'reset')) > 0) return;
      await sendLink(user, 'reset');
    });
  } catch (err) {
    console.error('Forgot password failed:', err.message);
    res.status(500).json({ error: 'Could not send the email' });
  }
});

// A signed-in person with a verified email asks for the reset link without typing the address again.
// The link opens the normal Reset password page. Not for the forced first-sign-in change (that one asks for
// the temporary password) and not for an unverified address (the link could go to the wrong mailbox).
router.post('/password-link', requireAuth, myEmailLimiter, async (req, res) => {
  try {
    const { rows } = await db.query(`select ${USER_COLUMNS} from users where id = $1`, [req.user.id]);
    const user = rows[0];
    if (!user) return res.status(401).json({ error: 'Account no longer exists' });
    if (!user.email_verified_at) {
      return res.status(400).json({ error: 'Verify your email first, then you can get the link here.' });
    }
    if (user.must_change_password) {
      return res.status(400).json({ error: 'Change your temporary password with the form on this page.' });
    }
    const wait = await cooldownLeft(user.id, 'reset');
    if (wait > 0) {
      return res
        .status(429)
        .json({ error: `Please wait ${wait} seconds before asking for another email.`, retryAfterSeconds: wait });
    }
    try {
      await sendLink(user, 'reset');
    } catch (err) {
      console.error('Sending the password link failed:', err.message);
      return res.status(502).json({ error: 'We could not send the email. Please try again later.' });
    }
    res.json({ ok: true, retryAfterSeconds: RESEND_COOLDOWN_SECONDS });
  } catch (err) {
    console.error('Password link failed:', err.message);
    res.status(500).json({ error: 'Could not send the email' });
  }
});

router.post('/reset-password', linkLimiter, async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
      return res.status(400).json({ error: 'This link is not valid.' });
    }
    // Checked before the link is used up, so a weak password does not waste it.
    if (!validPassword(newPassword)) {
      return res.status(400).json({ error: `New password must be ${PASSWORD_RULE}` });
    }
    const { rows } = await db.query(
      `select t.id, t.user_id, t.used_at, t.expires_at, u.must_change_password, u.password_hash
       from email_tokens t join users u on u.id = t.user_id
       where t.token_hash = $1 and t.purpose = 'reset'`,
      [sha256(token)]
    );
    const row = rows[0];
    if (!row || row.used_at || new Date(row.expires_at) < new Date()) {
      return res.status(400).json({ error: 'This link has expired or was already used. Ask for a new one.' });
    }
    if (await keepsTemporaryPassword(row, newPassword)) return res.status(422).json(SAME_PASSWORD);
    const claimed = await db.query(
      'update email_tokens set used_at = now() where id = $1 and used_at is null returning id',
      [row.id]
    );
    if (claimed.rowCount === 0) {
      return res.status(400).json({ error: 'This link has expired or was already used. Ask for a new one.' });
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    // Opening the link proves the person controls the mailbox, so the address counts as verified too.
    await db.query(
      `update users set password_hash = $1, must_change_password = false,
         email_verified_at = coalesce(email_verified_at, now()) where id = $2`,
      [newHash, row.user_id]
    );
    // Every device is signed out; the person signs in with the new password.
    await endAllSessions(row.user_id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Reset password failed:', err.message);
    res.status(500).json({ error: 'Could not reset the password' });
  }
});

// The saved session of a refresh token. just_used is worked out by the database, whose clock set revoked_at.
async function findSession(token) {
  const { rows } = await db.query(
    `select id, user_id, expires_at, revoked_at, remember, revoked_at > now() - interval '10 seconds' as just_used
     from refresh_tokens where token_hash = $1`,
    [sha256(token)]
  );
  return rows[0];
}

// Called by the website when it loads, and when the access token expires.
router.post('/refresh', requireCsrfHeader, async (req, res) => {
  const refuse = () => {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Session expired. Please log in again.' });
  };
  try {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'Not logged in' });

    let session = await findSession(token);
    if (!session) return refuse();

    // Rotate: revoke the old token, then issue a new one
    let rotated = false;
    if (!session.revoked_at) {
      if (new Date(session.expires_at) < new Date()) return refuse();
      const revoked = await db.query(
        'update refresh_tokens set revoked_at = now() where id = $1 and revoked_at is null returning id',
        [session.id]
      );
      rotated = revoked.rowCount > 0;
      if (!rotated) session = await findSession(token); // another request got there first: see what it did
      if (!session) return refuse();
    }

    // The token was already used. Tabs share one cookie, so when it was used a moment ago this is another tab:
    // it gets an access token, but no new cookie, because the first tab's cookie is the one to keep.
    // Later than that, assume the token was stolen and end every session of this user.
    if (!rotated) {
      if (endedOnPurpose(session)) return refuse();
      if (!session.just_used) {
        await endAllSessions(session.user_id);
        return refuse();
      }
    }

    const { rows } = await db.query(`select ${USER_COLUMNS} from users where id = $1`, [session.user_id]);
    const user = rows[0];
    if (!user) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Account no longer exists' });
    }

    if (rotated) await issueRefreshToken(res, user.id, session.remember);
    res.json({ accessToken: signAccessToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('Refresh failed:', err.message);
    res.status(500).json({ error: 'Could not refresh the session' });
  }
});

router.post('/logout', requireCsrfHeader, async (req, res) => {
  try {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (token) {
      await db.query(
        // ended on purpose (see endAllSessions), so another tab cannot use the token a moment later
        `update refresh_tokens set revoked_at = now(), expires_at = to_timestamp(0)
         where token_hash = $1 and revoked_at is null`,
        [sha256(token)]
      );
    }
  } catch (err) {
    console.error('Logout failed:', err.message);
  }
  clearRefreshCookie(res);
  res.status(204).end();
});

router.get('/me', requireSession, async (req, res) => {
  try {
    const { rows } = await db.query(
      `select ${USER_COLUMNS} from users where id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(401).json({ error: 'Account no longer exists' });
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    console.error('GET /me failed:', err.message);
    res.status(500).json({ error: 'Could not load the account' });
  }
});

// ---------- Profile ----------
const NAME_MAX = 40;

// Saves the profile, or skips the one-time profile step ({ skip: true }). Either way the step counts as done.
// Only the fields that are sent change. An empty display name or time zone clears it.
router.post('/profile', requireAuth, profileLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const sets = ['profile_done_at = coalesce(profile_done_at, now())'];
    const values = [];
    const add = (column, value) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };

    if (body.skip !== true) {
      if (body.displayName !== undefined) {
        if (body.displayName !== null && typeof body.displayName !== 'string') {
          return res.status(400).json({ error: 'Enter a name.', field: 'displayName' });
        }
        // Collapse runs of spaces; control characters (including line breaks) are not allowed
        const name = (body.displayName || '').replace(/\s+/g, ' ').trim();
        if (/[\u0000-\u001f\u007f]/.test(name) || /[<>]/.test(name)) {
          return res.status(400).json({ error: 'The name has characters that are not allowed.', field: 'displayName' });
        }
        if ([...name].length > NAME_MAX) {
          return res.status(400).json({ error: `Use ${NAME_MAX} characters or fewer.`, field: 'displayName' });
        }
        add('display_name', name || null);
      }
      if (body.timeZone !== undefined) {
        if (body.timeZone === null || body.timeZone === '') add('time_zone', null);
        else if (validTimeZone(body.timeZone)) add('time_zone', body.timeZone);
        else return res.status(400).json({ error: 'Choose a time zone from the list.', field: 'timeZone' });
      }
      if (body.avatar !== undefined) {
        if (!AVATAR_KEYS.includes(body.avatar)) {
          return res.status(400).json({ error: 'Choose one of the pictures.', field: 'avatar' });
        }
        add('avatar', body.avatar);
      }
    }

    values.push(req.user.id);
    const { rows } = await db.query(
      `update users set ${sets.join(', ')} where id = $${values.length} returning ${USER_COLUMNS}`,
      values
    );
    if (!rows[0]) return res.status(401).json({ error: 'Account no longer exists' });
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    console.error('Saving the profile failed:', err.message);
    res.status(500).json({ error: 'Could not save the profile' });
  }
});

// Hides ({ hidden: true }) or shows again ({ hidden: false }) the Getting started checklist
router.post('/onboarding', requireAuth, profileLimiter, async (req, res) => {
  try {
    const hidden = (req.body || {}).hidden;
    if (typeof hidden !== 'boolean') return res.status(400).json({ error: 'Send hidden as true or false' });
    const { rows } = await db.query(
      `update users set onboarding_hidden_at = ${hidden ? 'now()' : 'null'} where id = $1 returning ${USER_COLUMNS}`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(401).json({ error: 'Account no longer exists' });
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    console.error('Saving the checklist choice failed:', err.message);
    res.status(500).json({ error: 'Could not save that' });
  }
});

router.post('/change-password', requireSession, passwordLimiter, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !validPassword(newPassword)) {
      return res.status(400).json({ error: `New password must be ${PASSWORD_RULE}` });
    }

    const { rows } = await db.query(
      `select ${USER_COLUMNS}, password_hash from users where id = $1`,
      [req.user.id]
    );
    const user = rows[0];
    if (!user) return res.status(401).json({ error: 'Account no longer exists' });
    if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
      // The code tells the website that this 401 is not about the session
      return res.status(401).json({ error: 'Current password is incorrect', code: 'wrong_password' });
    }
    if (await keepsTemporaryPassword(user, newPassword)) return res.status(422).json(SAME_PASSWORD);

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    // Read before the sessions are ended below: this device keeps the choice it made at sign in
    const remember = await currentSessionRemembered(req);
    // A reset link that is still in a mailbox must not be able to replace the new password
    await cancelLinks(user.id, 'reset');
    await db.query(
      'update users set password_hash = $1, must_change_password = false where id = $2',
      [newHash, user.id]
    );
    // End every session so the new password must be used to log in again
    await endAllSessions(user.id);
    // This device stays signed in: it gets a fresh session. Every other device must log in again.
    await issueRefreshToken(res, user.id, remember);
    const updated = { ...user, must_change_password: false };
    res.json({ accessToken: signAccessToken(updated), user: publicUser(updated) });
  } catch (err) {
    console.error('Change password failed:', err.message);
    res.status(500).json({ error: 'Could not change the password' });
  }
});

// ---------- Admin routes (mounted at /api/admin) ----------
const adminRouter = express.Router();
adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/users', async (req, res) => {
  try {
    const { rows } = await db.query(
      `select ${USER_COLUMNS} from users order by id`
    );
    res.json(rows.map((r) => publicUser(r)));
  } catch (err) {
    console.error('GET /admin/users failed:', err.message);
    res.status(500).json({ error: 'Could not load users' });
  }
});

module.exports = { router, adminRouter, requireAuth, requireRole, requireVerified, finishWork };
