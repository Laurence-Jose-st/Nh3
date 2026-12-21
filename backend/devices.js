const express = require('express');
const { rateLimit } = require('express-rate-limit');
const db = require('./db');
const { requireAuth, requireRole } = require('./auth');

// ---------- Settings (change these in backend/.env, no code change needed) ----------
// A device counts as online if its last reading arrived within this many seconds.
const ONLINE_WINDOW_SECONDS = Number(process.env.ONLINE_WINDOW_SECONDS) || 120;
// Sensors that every device must report to pass the setup check.
const EXPECTED_SENSORS = (process.env.EXPECTED_SENSORS || 'temp,ph,ammonia')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/; // for example NH3-123 or NH3-SIM-001

// ---------- Helpers ----------
const mqttStatus = {}; // deviceCode -> { status, updatedAt }, from the device's MQTT status messages

function setMqttStatus(deviceCode, status) {
  mqttStatus[deviceCode] = { status, updatedAt: new Date().toISOString() };
}

function normalizeCode(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function isOnline(lastSeen) {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() <= ONLINE_WINDOW_SECONDS * 1000;
}

// A device is online when it sent a reading within the window, unless it announced "offline"
// (Ctrl+C on the simulator, or the broker's Last Will when a device drops) after that last reading.
// A newer reading always wins, so a device that restarts without sending "online" still counts.
function computeOnline(deviceCode, lastSeen) {
  if (!isOnline(lastSeen)) return false;
  const entry = mqttStatus[deviceCode];
  if (
    entry &&
    String(entry.status).toLowerCase() === 'offline' &&
    new Date(entry.updatedAt).getTime() >= new Date(lastSeen).getTime()
  ) {
    return false;
  }
  return true;
}

function humanAgo(date) {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 1000));
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// Wraps a route so an unexpected error becomes a clean 500 instead of crashing the request.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error(`${req.method} ${req.originalUrl} failed:`, err.message);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong' });
  }
};

// Last time the server saved a reading for each device (uses the server clock, not the device's).
async function getLastSeenMap(codes) {
  if (codes.length === 0) return {};
  const { rows } = await db.query(
    `select device_code, max(created_at) as last_seen
     from readings where device_code = any($1::text[]) group by device_code`,
    [codes]
  );
  const map = {};
  for (const row of rows) map[row.device_code] = row.last_seen;
  return map;
}

function describeDevice(row, lastSeen) {
  return {
    deviceCode: row.device_code,
    name: row.name,
    location: row.location,
    online: computeOnline(row.device_code, lastSeen),
    lastSeen: lastSeen || null,
    mqttStatus: mqttStatus[row.device_code] || null,
  };
}

// ---------- Setup checks (US-18) ----------
// Returns three checks, each pass, warning, fail, or skipped. A device can be linked when none fails.
async function runSetupChecks(code, userId) {
  const checks = [];
  const result = { deviceCode: code, checks, canLink: false, alreadyMine: false };

  // 1. Is the code valid and available? Unknown codes and codes owned by someone else give
  //    the same message, so people cannot probe which codes exist.
  const found = await db.query(
    `select d.device_code, ud.user_id
     from devices d
     left join user_devices ud on ud.device_code = d.device_code
     where d.device_code = $1`,
    [code]
  );
  const row = found.rows[0];
  const mine = row && row.user_id !== null && String(row.user_id) === String(userId);
  const available = row && row.user_id === null;

  if (!row || (!mine && !available)) {
    checks.push({
      id: 'code',
      label: 'Device code is valid',
      status: 'fail',
      message: 'This code is not valid, or the device is already linked to another account.',
      hint: 'Check the code on your device label, or ask your admin to register it.',
    });
    checks.push({ id: 'online', label: 'Device is online', status: 'skipped' });
    checks.push({ id: 'readings', label: 'Readings and settings are correct', status: 'skipped' });
    return result;
  }
  result.alreadyMine = Boolean(mine);
  checks.push({
    id: 'code',
    label: 'Device code is valid',
    status: 'pass',
    message: mine ? 'This device is already linked to your account.' : 'Code found and available.',
  });

  // 2. Has the device sent data recently?
  const seen = await db.query(
    'select max(created_at) as last_seen from readings where device_code = $1',
    [code]
  );
  const lastSeen = seen.rows[0] && seen.rows[0].last_seen;
  if (!lastSeen) {
    checks.push({
      id: 'online',
      label: 'Device is online',
      status: 'fail',
      message: 'No data has been received from this device yet.',
      hint: 'Check that the device is powered on, connected to Wi-Fi, and sending readings.',
    });
  } else if (isOnline(lastSeen)) {
    checks.push({
      id: 'online',
      label: 'Device is online',
      status: 'pass',
      message: `Last data received ${humanAgo(lastSeen)}.`,
    });
  } else {
    checks.push({
      id: 'online',
      label: 'Device is online',
      status: 'warning',
      message: `Last data received ${humanAgo(lastSeen)}, which is longer than ${ONLINE_WINDOW_SECONDS} seconds ago.`,
      hint: 'Check the device power and Wi-Fi connection.',
    });
  }

  // 3. Is it reporting every expected sensor?
  const latest = await db.getLatest(code);
  const reported = Object.keys(latest);
  const missing = EXPECTED_SENSORS.filter((sensor) => !reported.includes(sensor));
  if (reported.length === 0) {
    checks.push({
      id: 'readings',
      label: 'Readings and settings are correct',
      status: 'fail',
      message: 'There are no readings to check yet.',
      hint: 'Wait for the device to send data, then try again.',
    });
  } else if (missing.length > 0) {
    checks.push({
      id: 'readings',
      label: 'Readings and settings are correct',
      status: 'fail',
      message: `Missing sensors: ${missing.join(', ')}.`,
      hint: 'Check the sensor wiring and that the device sends these fields.',
    });
  } else {
    checks.push({
      id: 'readings',
      label: 'Readings and settings are correct',
      status: 'pass',
      message: `All expected sensors are reporting: ${EXPECTED_SENSORS.join(', ')}.`,
    });
  }

  result.canLink = !checks.some((c) => c.status === 'fail');
  return result;
}

// ---------- Ownership check for device routes ----------
// Users only reach devices linked to their account; admins reach every registered device.
// Anything else gets a 404, so people cannot tell whether a code exists.
async function requireDeviceAccess(req, res, next) {
  try {
    const code = normalizeCode(req.params.code);
    const allowed =
      req.user.role === 'admin'
        ? await db.query('select 1 from devices where device_code = $1', [code])
        : await db.query('select 1 from user_devices where user_id = $1 and device_code = $2', [
            req.user.id,
            code,
          ]);
    if (allowed.rowCount === 0) return res.status(404).json({ error: 'Device not found' });
    req.deviceCode = code;
    next();
  } catch (err) {
    console.error(`${req.method} ${req.originalUrl} failed:`, err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
}

const setupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
});

// ---------- User routes (mounted at /api/devices) ----------
const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  handle(async (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const { rows } = isAdmin
      ? await db.query('select d.device_code, d.name, d.location from devices d order by d.device_code')
      : await db.query(
          `select d.device_code, d.name, d.location
           from devices d
           join user_devices ud on ud.device_code = d.device_code
           where ud.user_id = $1
           order by d.device_code`,
          [req.user.id]
        );
    const lastSeen = await getLastSeenMap(rows.map((r) => r.device_code));
    res.json(rows.map((r) => describeDevice(r, lastSeen[r.device_code])));
  })
);

// Runs the setup checks without linking anything
router.post(
  '/check',
  setupLimiter,
  handle(async (req, res) => {
    const code = normalizeCode((req.body || {}).deviceCode);
    if (!CODE_RE.test(code)) {
      return res.status(400).json({ error: 'Enter a valid device code, for example NH3-123' });
    }
    res.json(await runSetupChecks(code, req.user.id));
  })
);

// Runs the setup checks and links the device to the logged-in user if none fails
router.post(
  '/claim',
  setupLimiter,
  handle(async (req, res) => {
    const code = normalizeCode((req.body || {}).deviceCode);
    if (!CODE_RE.test(code)) {
      return res.status(400).json({ error: 'Enter a valid device code, for example NH3-123' });
    }

    const result = await runSetupChecks(code, req.user.id);
    if (!result.canLink) return res.json({ ...result, linked: false });
    if (result.alreadyMine) return res.json({ ...result, linked: true });

    try {
      // device_code is unique in user_devices, so only one account can ever own a device
      await db.query('insert into user_devices (user_id, device_code) values ($1, $2)', [
        req.user.id,
        code,
      ]);
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'This device was just linked to another account.' });
      }
      throw err;
    }
    res.status(201).json({ ...result, linked: true });
  })
);

router.get(
  '/:code/latest',
  requireDeviceAccess,
  handle(async (req, res) => {
    const latest = await db.getLatest(req.deviceCode);
    const lastSeen = (await getLastSeenMap([req.deviceCode]))[req.deviceCode];
    res.json({
      deviceCode: req.deviceCode,
      online: computeOnline(req.deviceCode, lastSeen),
      lastSeen: lastSeen || null,
      mqttStatus: mqttStatus[req.deviceCode] || null,
      latest,
    });
  })
);

// Example: /api/devices/NH3-123/history?sensor=temp&from=2026-12-20&limit=100
router.get(
  '/:code/history',
  requireDeviceAccess,
  handle(async (req, res) => {
    const { sensor, from, to, limit } = req.query;
    try {
      res.json(await db.getHistory(req.deviceCode, { sensor, from, to, limit }));
    } catch {
      res.status(400).json({ error: 'Could not load history (check the date format)' });
    }
  })
);

// ---------- Admin routes (mounted at /api/admin/devices) ----------
const adminRouter = express.Router();
adminRouter.use(requireAuth, requireRole('admin'));

// Register a new device code so users can claim it
adminRouter.post(
  '/',
  handle(async (req, res) => {
    const body = req.body || {};
    const code = normalizeCode(body.deviceCode);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : null;
    const location = typeof body.location === 'string' ? body.location.trim().slice(0, 100) : null;
    if (!CODE_RE.test(code)) {
      return res.status(400).json({
        error: 'Device code must be 3 to 32 characters: letters, numbers, or dashes (for example NH3-123)',
      });
    }
    try {
      const { rows } = await db.query(
        `insert into devices (device_code, name, location)
         values ($1, $2, $3)
         returning device_code, name, location, created_at`,
        [code, name || null, location || null]
      );
      res.status(201).json({
        deviceCode: rows[0].device_code,
        name: rows[0].name,
        location: rows[0].location,
        createdAt: rows[0].created_at,
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'This device code is already registered' });
      }
      throw err;
    }
  })
);

// Every device with its owner and last seen time
adminRouter.get(
  '/',
  handle(async (req, res) => {
    const { rows } = await db.query(
      `select d.device_code, d.name, d.location, d.created_at, u.username as owner
       from devices d
       left join user_devices ud on ud.device_code = d.device_code
       left join users u on u.id = ud.user_id
       order by d.device_code`
    );
    const lastSeen = await getLastSeenMap(rows.map((r) => r.device_code));
    res.json(
      rows.map((r) => ({
        ...describeDevice(r, lastSeen[r.device_code]),
        owner: r.owner || null,
        createdAt: r.created_at,
      }))
    );
  })
);

// Unlink a device from its owner so it can be claimed again
adminRouter.delete(
  '/:code/owner',
  handle(async (req, res) => {
    const code = normalizeCode(req.params.code);
    const { rowCount } = await db.query('delete from user_devices where device_code = $1', [code]);
    if (rowCount === 0) return res.status(404).json({ error: 'This device is not linked to anyone' });
    res.status(204).end();
  })
);

module.exports = { router, adminRouter, setMqttStatus };
