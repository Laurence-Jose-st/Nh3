const express = require('express');
const { rateLimit } = require('express-rate-limit');
const db = require('./db');
const alerts = require('./alerts');
const { requireAuth } = require('./auth');
const { requireDeviceAccess } = require('./devices');

const SENSOR_RE = /^[A-Za-z0-9_]{1,32}$/;
const MAX_ABS = 1e9;

const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many changes. Please try again later.' },
});

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error(`${req.method} ${req.originalUrl} failed:`, err.message);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong' });
  }
};

// Accepts a number, a numeric string, or nothing (null, undefined or an empty string).
// Returns { value } or { error }.
function parseLimit(raw, name) {
  if (raw === null || raw === undefined || raw === '') return { value: null };
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(value) || Math.abs(value) > MAX_ABS) return { error: `The ${name} must be a number` };
  return { value };
}

const toLimit = (row) => ({
  min: row.min_value === null ? null : Number(row.min_value),
  max: row.max_value === null ? null : Number(row.max_value),
  updatedAt: row.updated_at,
});

// Mounted at /api/devices, after the main device routes. Every route needs login, and
// requireDeviceAccess means only the device's owner or an admin gets through (others get 404).
const router = express.Router();
router.use(requireAuth);

router.get(
  '/:code/limits',
  requireDeviceAccess,
  handle(async (req, res) => {
    const { rows } = await db.query(
      `select sensor_type, min_value, max_value, updated_at
       from sensor_limits where device_code = $1 order by sensor_type`,
      [req.deviceCode]
    );
    const limits = {};
    for (const row of rows) limits[row.sensor_type] = toLimit(row);
    res.json({ deviceCode: req.deviceCode, limits });
  })
);

// Body: { "min": 24, "max": 30 }. Either one can be left out, but not both.
router.put(
  '/:code/limits/:sensor',
  requireDeviceAccess,
  writeLimiter,
  handle(async (req, res) => {
    const sensor = req.params.sensor;
    if (!SENSOR_RE.test(sensor)) return res.status(400).json({ error: 'Choose a valid sensor' });

    const body = req.body || {};
    const min = parseLimit(body.min, 'minimum');
    const max = parseLimit(body.max, 'maximum');
    if (min.error || max.error) return res.status(400).json({ error: min.error || max.error });
    if (min.value === null && max.value === null) {
      return res.status(400).json({ error: 'Set a minimum, a maximum, or both' });
    }
    if (min.value !== null && max.value !== null && min.value >= max.value) {
      return res.status(400).json({ error: 'The minimum must be lower than the maximum' });
    }

    const { rows } = await db.query(
      `insert into sensor_limits (device_code, sensor_type, min_value, max_value, updated_by, updated_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (device_code, sensor_type) do update
         set min_value = excluded.min_value, max_value = excluded.max_value,
             updated_by = excluded.updated_by, updated_at = now()
       returning min_value, max_value, updated_at`,
      [req.deviceCode, sensor, min.value, max.value, req.user.id]
    );
    alerts.invalidateLimits(req.deviceCode);
    await alerts.reevaluateSensor(req.deviceCode, sensor);
    res.json({ sensor, limit: toLimit(rows[0]) });
  })
);

router.delete(
  '/:code/limits/:sensor',
  requireDeviceAccess,
  writeLimiter,
  handle(async (req, res) => {
    const sensor = req.params.sensor;
    if (!SENSOR_RE.test(sensor)) return res.status(400).json({ error: 'Choose a valid sensor' });

    const { rowCount } = await db.query('delete from sensor_limits where device_code = $1 and sensor_type = $2', [
      req.deviceCode,
      sensor,
    ]);
    if (rowCount === 0) return res.status(404).json({ error: 'No limits are set for this sensor' });
    alerts.invalidateLimits(req.deviceCode);
    await alerts.reevaluateSensor(req.deviceCode, sensor); // resolves any open alert
    res.status(204).end();
  })
);

// Open alerts first, then the most recent resolved ones.
// Example: /api/devices/NH3-123/alerts?limit=10
router.get(
  '/:code/alerts',
  requireDeviceAccess,
  handle(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const open = await db.query(
      'select count(*)::int as n from alerts where device_code = $1 and resolved_at is null',
      [req.deviceCode]
    );
    const { rows } = await db.query(
      `select id, sensor_type, direction, limit_value, trigger_value, peak_value, opened_at, resolved_at, resolved_value
       from alerts where device_code = $1
       order by (resolved_at is null) desc, opened_at desc, id desc
       limit $2`,
      [req.deviceCode, limit]
    );
    res.json({
      deviceCode: req.deviceCode,
      openCount: open.rows[0].n,
      alerts: rows.map((r) => ({
        id: String(r.id),
        sensor: r.sensor_type,
        direction: r.direction,
        limit: Number(r.limit_value),
        triggerValue: Number(r.trigger_value),
        peakValue: Number(r.peak_value),
        openedAt: r.opened_at,
        resolvedAt: r.resolved_at,
        resolvedValue: r.resolved_value === null ? null : Number(r.resolved_value),
      })),
    });
  })
);

module.exports = { router };
