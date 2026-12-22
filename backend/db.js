require('dotenv').config();
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL in backend/.env');
  process.exit(1);
}

// Supabase requires SSL. Set DATABASE_SSL=false only for a database on your own computer.
// If you ever get an SSL/certificate error with Supabase, tell your team before changing this.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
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

// Saves one row per numeric sensor value. Returns how many rows were saved.
async function saveReading(deviceCode, reading) {
  const sensors = [];
  const values = [];
  for (const [key, value] of Object.entries(reading)) {
    if (key === 'timestamp' || key === 'receivedAt') continue;
    if (typeof value === 'number' && Number.isFinite(value)) {
      sensors.push(key);
      values.push(value);
    }
  }
  if (sensors.length === 0) return 0;

  // Use the device's timestamp if it is valid, otherwise the current time.
  let recordedAt = new Date(reading.timestamp);
  if (Number.isNaN(recordedAt.getTime())) recordedAt = new Date();

  await pool.query(
    `insert into readings (device_code, sensor_type, value, recorded_at)
     select $1::text, t.sensor, t.val, $4::timestamptz
     from unnest($2::text[], $3::numeric[]) as t(sensor, val)`,
    [deviceCode, sensors, values, recordedAt.toISOString()]
  );
  return sensors.length;
}

async function listDevices() {
  const { rows } = await pool.query(
    'select device_code, name, location from devices order by device_code'
  );
  return rows;
}

// Newest value of each sensor for one device.
async function getLatest(deviceCode) {
  const { rows } = await pool.query(
    `select distinct on (sensor_type) sensor_type, value, recorded_at
     from readings
     where device_code = $1
     order by sensor_type, recorded_at desc`,
    [deviceCode]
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
function readingFilter(deviceCode, { sensor, from, to } = {}) {
  const conditions = ['device_code = $1'];
  const params = [deviceCode];
  if (sensor) {
    params.push(sensor);
    conditions.push(`sensor_type = $${params.length}`);
  }
  if (from) {
    params.push(from.toISOString());
    conditions.push(`recorded_at >= $${params.length}::timestamptz`);
  }
  if (to) {
    params.push(to.toISOString());
    conditions.push(`recorded_at <= $${params.length}::timestamptz`);
  }
  return { where: conditions.join(' and '), params };
}

const toReading = (row) => ({
  sensor: row.sensor_type,
  value: Number(row.value),
  recordedAt: row.recorded_at,
});

// One page of readings, newest first, plus the total number of matches.
// The id breaks ties (one reading has several sensors with the same time), so pages never overlap.
async function getHistoryPage(deviceCode, filter, { limit, offset }) {
  const { where, params } = readingFilter(deviceCode, filter);
  const counted = await pool.query(`select count(*)::int as total from readings where ${where}`, params);
  const page = await pool.query(
    `select sensor_type, value, recorded_at
     from readings
     where ${where}
     order by recorded_at desc, id desc
     limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { total: counted.rows[0].total, rows: page.rows.map(toReading) };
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
// Returns one row per bucket that has data: { t, avg, min, max, count }.
async function getSeries(deviceCode, sensor, { from, to, bucketSeconds }) {
  const { rows } = await pool.query(
    `select to_timestamp(floor(extract(epoch from recorded_at) / $3::double precision) * $3::double precision) as bucket,
            avg(value) as avg, min(value) as min, max(value) as max, count(*)::int as n
     from readings
     where device_code = $1 and sensor_type = $2
       and recorded_at >= $4::timestamptz and recorded_at <= $5::timestamptz
     group by bucket
     order by bucket`,
    [deviceCode, sensor, bucketSeconds, from.toISOString(), to.toISOString()]
  );
  return rows.map((r) => ({
    t: r.bucket,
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
  saveReading,
  listDevices,
  getLatest,
  getHistoryPage,
  countReadings,
  getReadingsForExport,
  getSeries,
  close,
};
