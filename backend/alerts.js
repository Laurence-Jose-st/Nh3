const db = require('./db');
const { ONLINE_WINDOW_SECONDS } = require('./freshness');

// A value must come back inside its limits by this fraction of the range before an alert
// resolves (5% of the range, inside the 10% "near limit" zone shown on the dashboard).
// Without it, a value hovering right at a limit would open and close alerts all day.
const RESOLVE_MARGIN = 0.05;
const CACHE_TTL_MS = 30 * 1000;
const limitsCache = new Map(); // deviceCode -> { at, limits }
let invalidations = 0;

const num = (value) => (value === null || value === undefined ? null : Number(value));

// The limits that raise alerts are the ones saved since the current owner linked the device. Limits of a previous
// owner stay in the table but no longer count, and a device without an owner raises no alerts.
// Limits of one device: { temp: { min: 24, max: 30 }, ph: { min: null, max: 8.5 } }
async function getLimits(deviceCode) {
  const hit = limitsCache.get(deviceCode);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.limits;

  const startedAt = invalidations;
  const { rows } = await db.query(
    `select l.sensor_type, l.min_value, l.max_value
     from sensor_limits l join user_devices ud on ud.device_code = l.device_code
     where l.device_code = $1 and l.updated_at >= ud.linked_at`,
    [deviceCode]
  );
  const limits = {};
  for (const row of rows) limits[row.sensor_type] = { min: num(row.min_value), max: num(row.max_value) };
  // Not kept when limits or owners changed while this was loading: it may already be out of date
  if (startedAt === invalidations) limitsCache.set(deviceCode, { at: Date.now(), limits });
  return limits;
}

function invalidateLimits(deviceCode) {
  invalidations += 1;
  limitsCache.delete(deviceCode);
}

// ---------- Pure rules (no database), so they are easy to test ----------
// Returns 'high', 'low', or null when the value is within its limits.
function classify(limit, value) {
  if (limit.max !== null && value > limit.max) return 'high';
  if (limit.min !== null && value < limit.min) return 'low';
  return null;
}

function resolveMargin(limit) {
  const span =
    limit.min !== null && limit.max !== null ? limit.max - limit.min : Math.abs(limit.min !== null ? limit.min : limit.max);
  return (span || 1) * RESOLVE_MARGIN;
}

function backInside(limit, value) {
  const margin = resolveMargin(limit);
  return (limit.max === null || value <= limit.max - margin) && (limit.min === null || value >= limit.min + margin);
}

// What to do with a new value, given the limit and the sensor's open alert (or null).
function decide(limit, value, open) {
  const direction = classify(limit, value);
  const crossed = direction === 'high' ? limit.max : limit.min;

  if (!open) return direction ? { type: 'open', direction, limit: crossed } : { type: 'none' };

  if (direction) {
    // the value jumped from one side of the range to the other: close one alert, open the other
    if (direction !== open.direction) return { type: 'flip', direction, limit: crossed };
    const moreExtreme = direction === 'high' ? value > open.peak : value < open.peak;
    if (moreExtreme || crossed !== open.limit) {
      return { type: 'update', peak: moreExtreme ? value : open.peak, limit: crossed };
    }
    return { type: 'none' };
  }
  return backInside(limit, value) ? { type: 'resolve' } : { type: 'none' };
}

// ---------- Database side ----------
// Closes the open alerts of device $1 at time $2 when its owner changes. devices.js runs it in the same statement
// that links or unlinks the device. resolved_value stays empty: the value did not come back to normal.
const CLOSE_OPEN_ALERTS = `update alerts set resolved_at = greatest($2::timestamptz, opened_at), resolved_value = null
  where device_code = $1 and resolved_at is null`;

async function openAlert(deviceCode, sensor, direction, limitValue, value, when) {
  // the unique index means a second, simultaneous attempt is quietly ignored
  await db.query(
    `insert into alerts (device_code, sensor_type, direction, limit_value, trigger_value, peak_value, opened_at)
     values ($1, $2, $3, $4, $5, $5, $6::timestamptz)
     on conflict (device_code, sensor_type) where resolved_at is null do nothing`,
    [deviceCode, sensor, direction, limitValue, value, when.toISOString()]
  );
}

async function resolveAlert(id, value, when) {
  await db.query(
    `update alerts set resolved_at = greatest($2::timestamptz, opened_at), resolved_value = $3
     where id = $1 and resolved_at is null`,
    [id, when.toISOString(), value]
  );
}

// Applies one value of one sensor. Returns what happened (for logging and tests).
async function applyToSensor(deviceCode, sensor, value, when, limit) {
  const { rows } = await db.query(
    `select id, direction, limit_value, peak_value
     from alerts where device_code = $1 and sensor_type = $2 and resolved_at is null`,
    [deviceCode, sensor]
  );
  const open = rows[0]
    ? { id: rows[0].id, direction: rows[0].direction, limit: Number(rows[0].limit_value), peak: Number(rows[0].peak_value) }
    : null;

  const action = decide(limit, value, open);
  if (action.type === 'open') {
    await openAlert(deviceCode, sensor, action.direction, action.limit, value, when);
  } else if (action.type === 'flip') {
    await resolveAlert(open.id, value, when);
    await openAlert(deviceCode, sensor, action.direction, action.limit, value, when);
  } else if (action.type === 'update') {
    await db.query('update alerts set peak_value = $2, limit_value = $3 where id = $1', [open.id, action.peak, action.limit]);
  } else if (action.type === 'resolve') {
    await resolveAlert(open.id, value, when);
  }
  return action.type;
}

// Time of the newest value that was compared with its limits, per device and sensor. An older one that arrives after
// it must not change the alert.
const newestSeen = new Map();

// Called for every reading that is not late. Alert times are the server's own clock
// (the device's clock can be wrong, and the website compares them with its own).
async function processReading(deviceCode, reading, { recordedAt, arrivedAt }) {
  const limits = await getLimits(deviceCode);
  const results = [];
  for (const [sensor, value] of Object.entries(reading)) {
    if (sensor === 'timestamp' || sensor === 'receivedAt') continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || !limits[sensor]) continue;
    const key = `${deviceCode}/${sensor}`;
    if (recordedAt < newestSeen.get(key)) continue;
    newestSeen.set(key, recordedAt);
    results.push({ sensor, action: await applyToSensor(deviceCode, sensor, value, arrivedAt, limits[sensor]) });
  }
  return results;
}

// Called after limits are saved or cleared, so the alert follows the new limits straight away
// instead of waiting for the next reading. It uses the newest reading that was not late when it arrived.
async function reevaluateSensor(deviceCode, sensor) {
  const limit = (await getLimits(deviceCode))[sensor];
  const now = new Date();
  if (!limit) {
    await db.query(
      `update alerts set resolved_at = $3::timestamptz, resolved_value = null
       where device_code = $1 and sensor_type = $2 and resolved_at is null`,
      [deviceCode, sensor, now.toISOString()]
    );
    return;
  }
  const { rows } = await db.query(
    `select r.value from readings r join user_devices ud on ud.device_code = r.device_code
     where r.device_code = $1 and r.sensor_type = $2 and r.created_at >= ud.linked_at
       and r.recorded_at >= r.created_at - make_interval(secs => $3)
     order by r.recorded_at desc, r.id desc limit 1`,
    [deviceCode, sensor, ONLINE_WINDOW_SECONDS]
  );
  if (rows[0]) await applyToSensor(deviceCode, sensor, Number(rows[0].value), now, limit);
}

module.exports = { CLOSE_OPEN_ALERTS, getLimits, invalidateLimits, classify, backInside, decide, processReading, reevaluateSensor };
