const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const db = require('./db');

if (!process.env.JWT_SECRET) {
  throw new Error('Missing JWT_SECRET in backend/.env');
}

// ---------- Settings ----------
const ACCESS_TTL = process.env.ACCESS_TOKEN_TTL || '15m'; // short-lived, kept in browser memory
const REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS) || 7; // long-lived, HttpOnly cookie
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
const cookieOptions = {
  ...clearCookieOptions,
  maxAge: REFRESH_DAYS * 24 * 60 * 60 * 1000,
};

const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;
// Used so a login for an unknown username takes as long as a real one.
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

function publicUser(row) {
  return {
    id: String(row.id),
    username: row.username,
    role: row.role,
    mustChangePassword: row.must_change_password,
  };
}

function signAccessToken(user) {
  return jwt.sign(
    { role: user.role, username: user.username },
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

async function issueRefreshToken(res, userId) {
  const token = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);
  // Only a hash is stored, so a database leak does not expose usable tokens.
  await db.query(
    'insert into refresh_tokens (user_id, token_hash, expires_at) values ($1, $2, $3)',
    [userId, sha256(token), expiresAt.toISOString()]
  );
  res.cookie(COOKIE_NAME, token, cookieOptions);
}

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
function requireAuth(req, res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Not logged in' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    req.user = { id: payload.sub, role: payload.role, username: payload.username };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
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

// ---------- Rate limits ----------
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
});

// ---------- Routes (mounted at /api/auth) ----------
const router = express.Router();

router.post('/signup', authLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
      return res.status(400).json({
        error: 'Username must be 3 to 30 characters: letters, numbers, or underscores',
      });
    }
    if (!validPassword(password)) {
      return res.status(400).json({ error: `Password must be ${PASSWORD_RULE}` });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    // The role is never taken from the request: sign up always creates a normal user.
    const { rows } = await db.query(
      `insert into users (username, password_hash, role)
       values ($1, $2, 'user')
       returning id, username, role, must_change_password`,
      [username.toLowerCase(), passwordHash]
    );
    res.status(201).json({ user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username is already taken' });
    }
    console.error('Signup failed:', err.message);
    res.status(500).json({ error: 'Could not create the account' });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const { rows } = await db.query(
      `select id, username, password_hash, role, must_change_password
       from users where username = $1`,
      [username.toLowerCase()]
    );
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) {
      // Same message for both cases so usernames cannot be guessed
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    await issueRefreshToken(res, user.id);
    res.json({ accessToken: signAccessToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('Login failed:', err.message);
    res.status(500).json({ error: 'Could not log in' });
  }
});

// Called by the website when it loads, and when the access token expires.
router.post('/refresh', requireCsrfHeader, async (req, res) => {
  try {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'Not logged in' });

    const { rows } = await db.query(
      'select id, user_id, expires_at, revoked_at from refresh_tokens where token_hash = $1',
      [sha256(token)]
    );
    const row = rows[0];
    if (!row) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    if (row.revoked_at) {
      // An already-used token is presented again. If it was just rotated (two tabs refreshing
      // at once) ignore it; otherwise assume theft and end every session for this user.
      const justRotated = Date.now() - new Date(row.revoked_at).getTime() < 10000;
      if (!justRotated) {
        await db.query(
          'update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null',
          [row.user_id]
        );
      }
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    if (new Date(row.expires_at) < new Date()) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    // Rotate: revoke the old token, then issue a new one
    const revoked = await db.query(
      'update refresh_tokens set revoked_at = now() where id = $1 and revoked_at is null returning id',
      [row.id]
    );
    if (revoked.rowCount === 0) {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    const userResult = await db.query(
      'select id, username, role, must_change_password from users where id = $1',
      [row.user_id]
    );
    const user = userResult.rows[0];
    if (!user) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Account no longer exists' });
    }

    await issueRefreshToken(res, user.id);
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
        'update refresh_tokens set revoked_at = now() where token_hash = $1 and revoked_at is null',
        [sha256(token)]
      );
    }
  } catch (err) {
    console.error('Logout failed:', err.message);
  }
  clearRefreshCookie(res);
  res.status(204).end();
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query(
      'select id, username, role, must_change_password from users where id = $1',
      [req.user.id]
    );
    if (!rows[0]) return res.status(401).json({ error: 'Account no longer exists' });
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    console.error('GET /me failed:', err.message);
    res.status(500).json({ error: 'Could not load the account' });
  }
});

router.post('/change-password', requireAuth, authLimiter, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !validPassword(newPassword)) {
      return res.status(400).json({ error: `New password must be ${PASSWORD_RULE}` });
    }

    const { rows } = await db.query(
      'select id, username, role, password_hash from users where id = $1',
      [req.user.id]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await db.query(
      'update users set password_hash = $1, must_change_password = false where id = $2',
      [newHash, user.id]
    );
    // End every session so the new password must be used to log in again
    await db.query(
      'update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null',
      [user.id]
    );
    // This device stays signed in: it gets a fresh session. Every other device must log in again.
    await issueRefreshToken(res, user.id);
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
      'select id, username, role, must_change_password, created_at from users order by id'
    );
    res.json(rows.map((r) => ({ ...publicUser(r), createdAt: r.created_at })));
  } catch (err) {
    console.error('GET /admin/users failed:', err.message);
    res.status(500).json({ error: 'Could not load users' });
  }
});

module.exports = { router, adminRouter, requireAuth, requireRole };
