const express = require('express');
const { rateLimit } = require('express-rate-limit');
const db = require('./db');
const alerts = require('./alerts');
const { ONLINE_WINDOW_SECONDS, isOld } = require('./freshness');
const { bucketStarts, localTime, validTimeZone } = require('./timeZones');
const { requireAuth, requireRole, requireVerified } = require('./auth');

// ---------- Settings (change these in backend/.env, no code change needed) ----------
// Sensors that every device must report to pass the setup check.
const EXPECTED_SENSORS = (process.env.EXPECTED_SENSORS || 'temp,ph,ammonia,humidity,chlorine')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Chart ranges: how far back to look, and how wide each averaged point is.
const SERIES_RANGES = {
  '1h': { seconds: 60 * 60, bucket: 60 },
  '6h': { seconds: 6 * 60 * 60, bucket: 5 * 60 },
  '24h': { seconds: 24 * 60 * 60, bucket: 15 * 60 },
  '7d': { seconds: 7 * 24 * 60 * 60, bucket: 60 * 60 },
};

// A custom chart range (the History page) may span at most a year.
const SERIES_MAX_SPAN_SECONDS = 366 * 24 * 60 * 60;
const SERIES_BUCKET_STEPS = [60, 5 * 60, 15 * 60, 60 * 60, 6 * 60 * 60, 24 * 60 * 60];
const SERIES_TARGET_POINTS = 400;

// Picks the time window and bucket size for /series.
// ?range=24h uses a preset. ?from=...&to=... (ISO times, "to" defaults to now and never goes past it)
// uses a custom window, with a bucket wide enough to keep the chart under about 400 points.
function seriesWindow(query, now) {
  if (query.from !== undefined && query.from !== '') {
    const from = new Date(String(query.from));
    if (Number.isNaN(from.getTime())) return { error: '"from" is not a valid date' };
    let to = now;
    if (query.to !== undefined && query.to !== '') {
      to = new Date(String(query.to));
      if (Number.isNaN(to.getTime())) return { error: '"to" is not a valid date' };
      if (to > now) to = now;
    }
    const span = (to.getTime() - from.getTime()) / 1000;
    if (span <= 0) return { error: 'The start date must be before the end date' };
    if (span > SERIES_MAX_SPAN_SECONDS) return { error: 'Choose a range of one year or less' };
    const bucket =
      SERIES_BUCKET_STEPS.find((step) => span / step <= SERIES_TARGET_POINTS) ||
      SERIES_BUCKET_STEPS[SERIES_BUCKET_STEPS.length - 1];
    return { rangeKey: 'custom', from, to, bucket };
  }

  const rangeKey = typeof query.range === 'string' ? query.range : '24h';
  const range = SERIES_RANGES[rangeKey];
  if (!range) return { error: `range must be one of ${Object.keys(SERIES_RANGES).join(', ')}` };
  return { rangeKey, from: new Date(now.getTime() - range.seconds * 1000), to: now, bucket: range.bucket };
}

const HISTORY_PAGE_SIZE = 10;
const HISTORY_MAX_PAGE_SIZE = 100;
// A CSV export holds every matching row in memory, so it has a ceiling (change it in .env if needed).
const exportMaxRows = () => Number(process.env.EXPORT_MAX_ROWS) || 100000;

const CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/; // for example NH3-123 or NH3-SIM-001

// ---------- Helpers ----------
const mqttStatus = {}; // deviceCode -> { status, updatedAt }, from the device's MQTT status messages

function setMqttStatus(deviceCode, status) {
  mqttStatus[deviceCode] = { status, updatedAt: new Date().toISOString() };
}

function normalizeCode(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

// Two clocks are involved: the database stamps each reading with its own clock, and this server
// has another one. They are never compared directly (they can differ by seconds or minutes).
// Instead the database reports how many seconds ago the newest reading was saved ("age"), and
// this server measures how many seconds ago a status message arrived. Durations measured by
// different clocks can be compared safely; clock times cannot.
//
// A reading arriving up to this many seconds after an "offline" message still counts as
// "before it", because the last reading can still be on its way into the database.
const OFFLINE_GRACE_SECONDS =
  process.env.OFFLINE_GRACE_SECONDS !== undefined ? Number(process.env.OFFLINE_GRACE_SECONDS) : 3;

// ageSeconds = how long ago the newest reading was saved (null/undefined = never)
function computeOnline(deviceCode, ageSeconds) {
  if (ageSeconds === null || ageSeconds === undefined) return false;
  if (ageSeconds > ONLINE_WINDOW_SECONDS) return false;

  // The device announced "offline" (Ctrl+C on the simulator, or the broker's Last Will when it
  // drops). That counts unless a reading was saved clearly after the message. A device that
  // restarts without sending "online" is still caught by its newer readings.
  const entry = mqttStatus[deviceCode];
  if (entry && String(entry.status).toLowerCase() === 'offline') {
    const statusAge = (Date.now() - new Date(entry.updatedAt).getTime()) / 1000;
    if (statusAge <= ageSeconds + OFFLINE_GRACE_SECONDS) return false;
  }
  return true;
}

function humanAgo(totalSeconds) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// The time zone that the website shows times in (?timeZone=Asia/Manila)
const queryTimeZone = (query) => (validTimeZone(query.timeZone) ? query.timeZone : 'UTC');

// Reads ?sensor=&from=&to= for the history table and the CSV export.
function parseReadingFilter(query) {
  const sensor = typeof query.sensor === 'string' && query.sensor.trim() ? query.sensor.trim() : null;
  if (sensor && !/^[A-Za-z0-9_]{1,32}$/.test(sensor)) return { error: 'Choose a valid sensor' };

  const dates = {};
  for (const key of ['from', 'to']) {
    if (query[key] === undefined || query[key] === '') continue;
    const date = new Date(String(query[key]));
    if (Number.isNaN(date.getTime())) return { error: `"${key}" is not a valid date` };
    dates[key] = date;
  }
  if (dates.from && dates.to && dates.from > dates.to) {
    return { error: 'The start date must be before the end date' };
  }
  return { filter: { sensor, from: dates.from || null, to: dates.to || null } };
}

// Text cells are quoted, and a leading = + - @ is neutralised so a spreadsheet never runs
// a device-supplied sensor name as a formula.
function csvText(value) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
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

// When each device's newest reading was saved. The age comes from the database's own clock;
// lastSeen is worked out from it, so it is consistent with this server's clock.
async function getLastSeenMap(codes) {
  if (codes.length === 0) return {};
  const { rows } = await db.query(
    `select device_code, extract(epoch from (now() - max(created_at)))::float8 as age_seconds
     from readings where device_code = any($1::text[]) group by device_code`,
    [codes]
  );
  const map = {};
  for (const row of rows) {
    const ageSeconds = Math.max(0, Number(row.age_seconds));
    map[row.device_code] = { ageSeconds, lastSeen: new Date(Date.now() - ageSeconds * 1000) };
  }
  return map;
}

function describeDevice(row, seen) {
  return {
    deviceCode: row.device_code,
    name: row.name,
    location: row.location,
    online: computeOnline(row.device_code, seen && seen.ageSeconds),
    lastSeen: seen ? seen.lastSeen : null,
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
    `select extract(epoch from (now() - max(created_at)))::float8 as age_seconds
     from readings where device_code = $1`,
    [code]
  );
  const age = seen.rows[0] ? seen.rows[0].age_seconds : null;
  if (age === null || age === undefined) {
    checks.push({
      id: 'online',
      label: 'Device is online',
      status: 'fail',
      message: 'No data has been received from this device yet.',
      hint: 'Check that the device is powered on, connected to Wi-Fi, and sending readings.',
    });
  } else if (age <= ONLINE_WINDOW_SECONDS) {
    checks.push({
      id: 'online',
      label: 'Device is online',
      status: 'pass',
      message: `Last data received ${humanAgo(age)}.`,
    });
  } else {
    checks.push({
      id: 'online',
      label: 'Device is online',
      status: 'warning',
      message: `Last data received ${humanAgo(age)}, which is longer than ${ONLINE_WINDOW_SECONDS} seconds ago.`,
      hint: 'Check the device power and Wi-Fi connection.',
    });
  }

  // 3. Is it reporting every expected sensor? A sensor is silent when its last value is more than 2 minutes older than
  //    the newest data of the device itself, so this also works for a device that is offline.
  const latest = await db.getLatest(code);
  const reported = Object.keys(latest);
  const newest = Math.max(...reported.map((sensor) => latest[sensor].recordedAt.getTime()));
  const missing = EXPECTED_SENSORS.filter((sensor) => !latest[sensor]);
  const silent = EXPECTED_SENSORS.filter((sensor) => latest[sensor] && isOld(latest[sensor].recordedAt, newest));
  if (reported.length === 0) {
    checks.push({
      id: 'readings',
      label: 'Readings and settings are correct',
      status: 'fail',
      message: 'There are no readings to check yet.',
      hint: 'Wait for the device to send data, then try again.',
    });
  } else if (missing.length > 0 || silent.length > 0) {
    const problems = [];
    if (missing.length > 0) problems.push(`Missing sensors: ${missing.join(', ')}.`);
    if (silent.length > 0) problems.push(`No new data from: ${silent.join(', ')}.`);
    checks.push({
      id: 'readings',
      label: 'Readings and settings are correct',
      status: 'fail',
      message: problems.join(' '),
      hint: 'Check the sensor wiring and that the device sends these fields.',
    });
  } else {
    const online = age <= ONLINE_WINDOW_SECONDS;
    checks.push({
      id: 'readings',
      label: 'Readings and settings are correct',
      status: 'pass',
      message: `All expected sensors ${online ? 'are reporting' : 'were in its last data'}: ${EXPECTED_SENSORS.join(', ')}.`,
    });
  }

  result.canLink = !checks.some((c) => c.status === 'fail');
  return result;
}

// ---------- Ownership check for device routes ----------
// Users only reach devices linked to their account; admins reach every registered device.
// Anything else gets a 404, so people cannot tell whether a code exists.
//
// An owner only sees data from after they linked the device; older data belongs to a previous owner.
// It is hidden, not deleted, and admins still see it (for them both values below stay null):
//   req.since        when the device was linked, by the database's clock (readings and limits)
//   req.sinceServer  the same moment by this server's clock (alerts are stamped with that one)
async function requireDeviceAccess(req, res, next) {
  try {
    const code = normalizeCode(req.params.code);
    const allowed =
      req.user.role === 'admin'
        ? await db.query('select 1 from devices where device_code = $1', [code])
        : await db.query(
            `select linked_at::text as since, extract(epoch from (now() - linked_at))::float8 as age_seconds
             from user_devices where user_id = $1 and device_code = $2`,
            [req.user.id, code]
          );
    if (allowed.rowCount === 0) return res.status(404).json({ error: 'Device not found' });
    const { since, age_seconds: age } = allowed.rows[0];
    req.deviceCode = code;
    req.since = since || null;
    req.sinceServer = since ? new Date(Date.now() - age * 1000).toISOString() : null;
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

const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many exports. Please try again later.' },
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
    const seen = await getLastSeenMap(rows.map((r) => r.device_code));
    res.json(rows.map((r) => describeDevice(r, seen[r.device_code])));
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
  requireVerified, // adding a device needs a confirmed email address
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
      // device_code is unique in user_devices, so only one account can ever own a device.
      // An alert that is still open belongs to the past: it is closed in the same step.
      await db.query(
        `with closed as (${alerts.CLOSE_OPEN_ALERTS})
         insert into user_devices (user_id, device_code) values ($3, $1)`,
        [code, new Date().toISOString(), req.user.id]
      );
      alerts.invalidateLimits(code);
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
    const latest = await db.getLatest(req.deviceCode, req.since);
    // A value can be old even when the device is online: one sensor may have stopped
    for (const reading of Object.values(latest)) reading.stale = isOld(reading.recordedAt);
    const seen = (await getLastSeenMap([req.deviceCode]))[req.deviceCode];
    res.json({
      deviceCode: req.deviceCode,
      online: computeOnline(req.deviceCode, seen && seen.ageSeconds),
      lastSeen: seen ? seen.lastSeen : null,
      mqttStatus: mqttStatus[req.deviceCode] || null,
      latest,
    });
  })
);

// One page of the History table, newest first. One row per reading time, with a value for each sensor
// and the worst status among them. status=normal|warning|critical keeps only rows with that status.
// Example: /api/devices/NH3-123/history?status=warning&from=2026-12-20T00:00:00Z&page=2&pageSize=10
router.get(
  '/:code/history',
  requireDeviceAccess,
  handle(async (req, res) => {
    const parsed = parseReadingFilter(req.query);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
    if (status && !['normal', 'warning', 'critical'].includes(status)) {
      return res.status(400).json({ error: 'Choose a valid status' });
    }

    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || HISTORY_PAGE_SIZE, 1), HISTORY_MAX_PAGE_SIZE);
    const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 1000000);
    const { total, rows } = await db.getHistoryPage(req.deviceCode, { ...parsed.filter, status, since: req.since }, {
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    res.json({
      deviceCode: req.deviceCode,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      rows,
    });
  })
);

// Every matching reading as a CSV file (oldest first), with its time in UTC and in the time zone of the user.
// Example: /api/devices/NH3-123/export.csv?sensor=temp&from=2026-12-14T00:00:00Z&timeZone=Asia/Manila
router.get(
  '/:code/export.csv',
  requireDeviceAccess,
  exportLimiter,
  handle(async (req, res) => {
    const parsed = parseReadingFilter(req.query);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const filter = { ...parsed.filter, since: req.since };
    const total = await db.countReadings(req.deviceCode, filter);
    if (total > exportMaxRows()) {
      return res.status(400).json({
        error: `Too many readings to export (${total}). Choose a shorter date range or a single sensor.`,
      });
    }

    const readings = await db.getReadingsForExport(req.deviceCode, filter);
    const timeZone = queryTimeZone(req.query);
    const toLocal = localTime(timeZone);
    const lines = [`device,timestamp,sensor,value,local time (${timeZone})`];
    for (const reading of readings) {
      const recordedAt = new Date(reading.recordedAt);
      lines.push(
        [
          csvText(req.deviceCode),
          recordedAt.toISOString(),
          csvText(reading.sensor),
          String(reading.value),
          toLocal(recordedAt),
        ].join(',')
      );
    }
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${req.deviceCode}-readings.csv"`,
      'Cache-Control': 'no-store',
    });
    res.send(lines.join('\r\n') + '\r\n');
  })
);

// Averaged readings for the trend chart. starts = when every point starts, also those without data.
// Example: /api/devices/NH3-123/series?sensor=temp&range=24h&timeZone=Asia/Manila
router.get(
  '/:code/series',
  requireDeviceAccess,
  handle(async (req, res) => {
    const sensor = typeof req.query.sensor === 'string' ? req.query.sensor.trim() : '';
    if (!/^[A-Za-z0-9_]{1,32}$/.test(sensor)) {
      return res.status(400).json({ error: 'Choose a sensor' });
    }
    const window = seriesWindow(req.query, new Date());
    if (window.error) return res.status(400).json({ error: window.error });
    const { rangeKey, from, to, bucket } = window;

    const starts = bucketStarts(from, to, bucket, queryTimeZone(req.query));
    const points = await db.getSeries(req.deviceCode, sensor, {
      from,
      to,
      starts,
      since: req.since,
    });
    res.json({
      deviceCode: req.deviceCode,
      sensor,
      range: rangeKey,
      from: from.toISOString(),
      to: to.toISOString(),
      bucketSeconds: bucket,
      starts,
      points,
    });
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
      `select d.device_code, d.name, d.location, d.created_at, coalesce(u.email, u.username) as owner
       from devices d
       left join user_devices ud on ud.device_code = d.device_code
       left join users u on u.id = ud.user_id
       order by d.device_code`
    );
    const seen = await getLastSeenMap(rows.map((r) => r.device_code));
    res.json(
      rows.map((r) => ({
        ...describeDevice(r, seen[r.device_code]),
        owner: r.owner || null,
        createdAt: r.created_at,
      }))
    );
  })
);

// Unlink a device from its owner so it can be claimed again. The owner's open alerts are closed with it.
adminRouter.delete(
  '/:code/owner',
  handle(async (req, res) => {
    const code = normalizeCode(req.params.code);
    const { rowCount } = await db.query(
      `with unlinked as (delete from user_devices where device_code = $1 returning device_code),
            closed as (${alerts.CLOSE_OPEN_ALERTS} and device_code in (select device_code from unlinked))
       select device_code from unlinked`,
      [code, new Date().toISOString()]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'This device is not linked to anyone' });
    alerts.invalidateLimits(code);
    res.status(204).end();
  })
);

module.exports = { router, adminRouter, setMqttStatus, requireDeviceAccess, seriesWindow };
