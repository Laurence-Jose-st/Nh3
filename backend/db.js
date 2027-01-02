require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL in backend/.env');
  process.exit(1);
}

// Supabase requires SSL. Set DATABASE_SSL=false only for a database on your own computer.
// The certificate proves that the server really is Supabase's. It is public, not a secret, and valid until April 2031.
// A new one: Supabase, Database settings, SSL Configuration. After a certificate error, never turn the check off.
const ssl =
  process.env.DATABASE_SSL === 'false'
    ? false
    : { rejectUnauthorized: true, ca: fs.readFileSync(path.join(__dirname, 'supabase-ca.crt'), 'utf8') };

const pool = new Pool({
  // SSL settings in the address (such as ?sslmode=require) would replace the ones above, so they are left out.
  connectionString: process.env.DATABASE_URL.replace(/([?&])(?:ssl\w*|uselibpqcompat)=[^&]*/gi, '$1'),
  ssl,
  max: 5,
});

pool.on('error', (err) => console.error('Database pool error:', err.message));

// Devices already confirmed to exist, so we don't query for every message.
const knownDevices = new Set();

// Generic helper used by auth.js and the seed script. Always pass values as parameters.
function query(text, params) {
  return pool.query(text, params);
}

async function testConnection() {
  const { rows } = await pool.query('select now() as now');
  return rows[0].now;
}

async function deviceExists(deviceCode) {
  if (knownDevices.has(deviceCode)) return true;
  const { rowCount } = await pool.query(
    'select 1 from devices where device_code = $1',
    [deviceCode]
  );
  if (rowCount > 0) {
    knownDevices.add(deviceCode);
    return true;
  }
  return false;
}

// A device clock can be wrong, so its timestamp is only used when it is believable: at most a minute ahead, and not
// older than 30 days (a device may send readings it saved up while it was offline).
const MAX_AHEAD_MS = 60 * 1000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// When a reading was taken. Accepts an ISO date, or Unix time in seconds or milliseconds. Anything else, or a time
// that is not believable, becomes the time of arrival.
function readingTime(timestamp, now) {
  let time = NaN;
  if (typeof timestamp === 'string') time = new Date(timestamp).getTime();
  // As milliseconds, numbers this small are dates before 1974, so they must be seconds
  else if (typeof timestamp === 'number') time = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const believable = time <= now.getTime() + MAX_AHEAD_MS && time >= now.getTime() - MAX_AGE_MS;
  return believable ? new Date(time) : now;
}

// Splits a message of a device into its sensor values and the fields that cannot be one, both as [name, value] pairs.
// Text is never turned into a number: every number becomes a sensor, and a field like "firmware": "1.2" is not one.
function splitReading(reading) {
  const fields = Object.entries(reading).filter(([key]) => key !== 'timestamp' && key !== 'receivedAt');
  const isNumber = ([, value]) => typeof value === 'number' && Number.isFinite(value);
  return { values: fields.filter(isNumber), ignored: fields.filter((field) => !isNumber(field)) };
}

// Saves one row per numeric sensor value, measured at recordedAt (see readingTime). Returns how many rows were saved.
// A value that is already there (same sensor, time and value) is a repeated message, and is not saved again.
// kept = the broker kept this message from earlier. created_at says when a device was last heard from, so such a
// message gets the time it was measured, not the time of today.
async function saveReading(deviceCode, reading, recordedAt, { kept = false } = {}) {
  const fields = splitReading(reading).values;
  const sensors = fields.map(([sensor]) => sensor);
  const values = fields.map(([, value]) => value);
  if (sensors.length === 0) return 0;

  const { rowCount } = await pool.query(
    `insert into readings (device_code, sensor_type, value, recorded_at, created_at)
     select $1::text, t.sensor, t.val, $4::timestamptz,
            case when $5::boolean then least(now(), $4::timestamptz) else now() end
     from unnest($2::text[], $3::numeric[]) as t(sensor, val)
     where not exists (
       select 1 from readings r
       where r.device_code = $1::text and r.sensor_type = t.sensor and r.recorded_at = $4::timestamptz and r.value = t.val
     )`,
    [deviceCode, sensors, values, recordedAt.toISOString(), kept]
  );
  return rowCount;
}

async function listDevices() {
  const { rows } = await pool.query(
    'select device_code, name, location from devices order by device_code'
  );
  return rows;
}

// since (here and below) hides what was saved before that time: the data of a previous owner. Empty = everything.

// Newest value of each sensor for one device. With two values for the same moment, the last one saved counts
// (the same in getHistoryPage).
async function getLatest(deviceCode, since = null) {
  const { rows } = await pool.query(
    `select distinct on (sensor_type) sensor_type, value, recorded_at
     from readings
     where device_code = $1 and ($2::timestamptz is null or created_at >= $2::timestamptz)
     order by sensor_type, recorded_at desc, id desc`,
    [deviceCode, since]
  );
  const latest = {};
  for (const row of rows) {
    latest[row.sensor_type] = {
      value: Number(row.value),
      recordedAt: row.recorded_at,
    };
  }
  return latest;
}

// WHERE clause shared by the history table, the row count and the CSV export.
// sensor, from and to are optional; values always go in as parameters.
function readingFilter(deviceCode, { sensor, from, to, since } = {}, alias = '') {
  const conditions = [`${alias}device_code = $1`, `($2::timestamptz is null or ${alias}created_at >= $2::timestamptz)`];
  const params = [deviceCode, since || null];
  if (sensor) {
    params.push(sensor);
    conditions.push(`${alias}sensor_type = $${params.length}`);
  }
  if (from) {
    params.push(from.toISOString());
    conditions.push(`${alias}recorded_at >= $${params.length}::timestamptz`);
  }
  if (to) {
    params.push(to.toISOString());
    conditions.push(`${alias}recorded_at <= $${params.length}::timestamptz`);
  }
  return { where: conditions.join(' and '), params };
}

const toReading = (row) => ({
  sensor: row.sensor_type,
  value: Number(row.value),
  recordedAt: row.recorded_at,
});

// Status of one reading, worked out in SQL with the same rules as sensorStatus() in the frontend (lib/limits.js):
//   0 = no limits set, 1 = normal, 2 = warning (near a limit, or past it by up to 10% of the range),
//   3 = critical (past a limit by more than 10% of the range).
const STATUS_NAMES = ['unset', 'normal', 'warning', 'critical'];
const STATUS_RANK = { normal: 1, warning: 2, critical: 3 };

// The readings are grouped by time: a device sends all its sensors in one message, so they share one
// recorded_at. Each History row is one time with a value per sensor and the worst status among them.
// status (optional) = 'normal' | 'warning' | 'critical' keeps only the times with that worst status.
const HISTORY_CTE = (where, statusRank) => `
  with joined as (
    select r.id, r.recorded_at, r.sensor_type, r.value, l.min_value as lo, l.max_value as hi,
           coalesce(nullif(case when l.min_value is not null and l.max_value is not null
                               then l.max_value - l.min_value
                               else abs(coalesce(l.min_value, l.max_value)) end, 0), 1) as span
    from readings r
    left join sensor_limits l on l.device_code = r.device_code and l.sensor_type = r.sensor_type
      and ($2::timestamptz is null or l.updated_at >= $2::timestamptz)
    where ${where}
  ),
  scored as (
    select id, recorded_at, sensor_type, value,
           case
             when lo is null and hi is null then 0
             when greatest(coalesce(value - hi, -1e18), coalesce(lo - value, -1e18)) > 0 then
               case when greatest(coalesce(value - hi, -1e18), coalesce(lo - value, -1e18)) / span > 0.1 then 3 else 2 end
             when (hi is not null and value >= hi - span * 0.1) or (lo is not null and value <= lo + span * 0.1) then 2
             else 1
           end as rank
    from joined
  ),
  per_time as (
    select recorded_at, max(rank) as rank
    from scored
    group by recorded_at
    ${statusRank ? `having max(rank) = ${statusRank}` : ''}
  )`;

// One page of History, newest first: { total, rows: [{ recordedAt, status, values: { temp: 24.1, ... } }] }.
// total counts times (rows of the table), not single sensor values.
async function getHistoryPage(deviceCode, filter, { limit, offset }) {
  const { status, ...range } = filter;
  const { where, params } = readingFilter(deviceCode, { from: range.from, to: range.to, since: range.since }, 'r.');
  const cte = HISTORY_CTE(where, STATUS_RANK[status] || 0);

  const counted = await pool.query(`${cte} select count(*)::int as total from per_time`, params);
  const page = await pool.query(
    `${cte},
     page as (
       select recorded_at, rank from per_time order by recorded_at desc limit $${params.length + 1} offset $${params.length + 2}
     )
     select p.recorded_at, p.rank, s.sensor_type, s.value
     from page p
     join scored s on s.recorded_at = p.recorded_at
     order by p.recorded_at desc, s.sensor_type, s.id`,
    [...params, limit, offset]
  );

  const byTime = new Map();
  for (const row of page.rows) {
    const key = new Date(row.recorded_at).getTime();
    if (!byTime.has(key)) {
      byTime.set(key, { recordedAt: row.recorded_at, status: STATUS_NAMES[row.rank], values: {} });
    }
    byTime.get(key).values[row.sensor_type] = Number(row.value);
  }
  return { total: counted.rows[0].total, rows: [...byTime.values()] };
}

async function countReadings(deviceCode, filter) {
  const { where, params } = readingFilter(deviceCode, filter);
  const { rows } = await pool.query(`select count(*)::int as total from readings where ${where}`, params);
  return rows[0].total;
}

// Every matching reading, oldest first (the order spreadsheets expect). Check countReadings first.
async function getReadingsForExport(deviceCode, filter) {
  const { where, params } = readingFilter(deviceCode, filter);
  const { rows } = await pool.query(
    `select sensor_type, value, recorded_at
     from readings
     where ${where}
     order by recorded_at asc, id asc`,
    params
  );
  return rows.map(toReading);
}

// Readings averaged into time buckets for charts (a week of 5-second readings is far too many points).
// starts = when each bucket starts, oldest first.
// Returns one row per bucket that has data: { t, avg, min, max, count }.
async function getSeries(deviceCode, sensor, { from, to, starts, since = null }) {
  const { rows } = await pool.query(
    `select width_bucket(recorded_at, $3::timestamptz[]) as bucket,
            avg(value) as avg, min(value) as min, max(value) as max, count(*)::int as n
     from readings
     where device_code = $1 and sensor_type = $2
       and recorded_at >= $4::timestamptz and recorded_at <= $5::timestamptz
       and ($6::timestamptz is null or created_at >= $6::timestamptz)
     group by bucket
     order by bucket`,
    [deviceCode, sensor, starts.map((start) => start.toISOString()), from.toISOString(), to.toISOString(), since]
  );
  return rows.map((r) => ({
    t: starts[r.bucket - 1],
    avg: Number(r.avg),
    min: Number(r.min),
    max: Number(r.max),
    count: r.n,
  }));
}

async function close() {
  await pool.end();
}

module.exports = {
  query,
  testConnection,
  deviceExists,
  readingTime,
  splitReading,
  saveReading,
  listDevices,
  getLatest,
  getHistoryPage,
  countReadings,
  getReadingsForExport,
  getSeries,
  close,
};
