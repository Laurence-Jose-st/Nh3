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
       from sensor_limits where device_code = $1 and ($2::timestamptz is null or updated_at >= $2::timestamptz)
       order by sensor_type`,
      [req.deviceCode, req.since]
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

    // An owner can only remove a limit they can see, never one kept from a previous owner
    const { rowCount } = await db.query(
      `delete from sensor_limits where device_code = $1 and sensor_type = $2
         and ($3::timestamptz is null or updated_at >= $3::timestamptz)`,
      [req.deviceCode, sensor, req.since]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'No limits are set for this sensor' });
    alerts.invalidateLimits(req.deviceCode);
    await alerts.reevaluateSensor(req.deviceCode, sensor); // resolves any open alert
    res.status(204).end();
  })
);

// Severity of an alert, worked out in SQL so the list can be filtered and paged by it.
// Same rule as the website's sensor cards: past the limit by up to 10% of the range is a
// Warning, further is Critical. An alert whose limit was removed since counts as Critical.
const SEVERITY_SQL = `
  case
    when l.device_code is null or (l.min_value is null and l.max_value is null) then 'critical'
    when (case when a.direction = 'high' then a.peak_value - a.limit_value else a.limit_value - a.peak_value end)
         / coalesce(nullif(case when l.min_value is not null and l.max_value is not null
                                then l.max_value - l.min_value
                                else abs(coalesce(l.min_value, l.max_value)) end, 0), 1) > 0.1
      then 'critical'
    else 'warning'
  end`;

const ALERT_COLUMNS = `a.id, a.sensor_type, a.direction, a.limit_value, a.trigger_value, a.peak_value,
  a.opened_at, a.resolved_at, a.resolved_value, ${SEVERITY_SQL} as severity`;

// $1 = device, $2 = req.sinceServer
const ALERT_FROM = `from alerts a
  left join sensor_limits l on l.device_code = a.device_code and l.sensor_type = a.sensor_type
  where a.device_code = $1 and ($2::timestamptz is null or a.opened_at >= $2::timestamptz)`;

const toAlert = (r) => ({
  id: String(r.id),
  sensor: r.sensor_type,
  direction: r.direction,
  limit: Number(r.limit_value),
  triggerValue: Number(r.trigger_value),
  peakValue: Number(r.peak_value),
  severity: r.severity,
  openedAt: r.opened_at,
  resolvedAt: r.resolved_at,
  resolvedValue: r.resolved_value === null ? null : Number(r.resolved_value),
});

// Open alerts first, then the most recent resolved ones.
// Example: /api/devices/NH3-123/alerts?limit=10 (the Dashboard panel)
// Paged, for the Alerts page: /api/devices/NH3-123/alerts?page=1&pageSize=10&severity=critical
router.get(
  '/:code/alerts',
  requireDeviceAccess,
  handle(async (req, res) => {
    const open = await db.query(
      `select count(*)::int as n from alerts where device_code = $1 and resolved_at is null
         and ($2::timestamptz is null or opened_at >= $2::timestamptz)`,
      [req.deviceCode, req.sinceServer]
    );
    const order = 'order by (a.resolved_at is null) desc, a.opened_at desc, a.id desc';

    if (req.query.page === undefined) {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
      const { rows } = await db.query(
        `select ${ALERT_COLUMNS} ${ALERT_FROM} ${order} limit $3`,
        [req.deviceCode, req.sinceServer, limit]
      );
      return res.json({ deviceCode: req.deviceCode, openCount: open.rows[0].n, alerts: rows.map(toAlert) });
    }

    const severity = req.query.severity;
    if (severity !== undefined && severity !== 'warning' && severity !== 'critical') {
      return res.status(400).json({ error: 'Choose warning or critical' });
    }
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || 10, 1), 100);

    const filtered = `select ${ALERT_COLUMNS} ${ALERT_FROM}`;
    const bySeverity = severity ? 'where severity = $3' : '';
    const args = severity ? [req.deviceCode, req.sinceServer, severity] : [req.deviceCode, req.sinceServer];

    const count = await db.query(`select count(*)::int as n from (${filtered}) x ${bySeverity}`, args);
    const total = count.rows[0].n;
    const totalPages = Math.max(Math.ceil(total / pageSize), 1);
    const safePage = Math.min(page, totalPages);

    const { rows } = await db.query(
      `select * from (${filtered}) x ${bySeverity}
       order by (resolved_at is null) desc, opened_at desc, id desc
       limit ${severity ? '$4' : '$3'} offset ${severity ? '$5' : '$4'}`,
      [...args, pageSize, (safePage - 1) * pageSize]
    );
    res.json({
      deviceCode: req.deviceCode,
      openCount: open.rows[0].n,
      page: safePage,
      pageSize,
      total,
      totalPages,
      alerts: rows.map(toAlert),
    });
  })
);

module.exports = { router };
