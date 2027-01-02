require('dotenv').config();
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mqtt = require('mqtt');
const db = require('./db');
const auth = require('./auth');
const devices = require('./devices');
const alerts = require('./alerts');
const freshness = require('./freshness');
const limits = require('./limits');
const visitorAddress = require('./visitorAddress');

// ---------- Check required settings ----------
const required = ['MQTT_URL', 'MQTT_USERNAME', 'MQTT_PASSWORD', 'DATABASE_URL', 'JWT_SECRET'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error('Missing values in backend/.env:', missing.join(', '));
  process.exit(1);
}

// ---------- Express server ----------
const app = express();

// Behind Vercel and Render, the request limits must see the real address of each visitor.
visitorAddress.install(app);

// Security headers (including Strict-Transport-Security, which browsers apply over HTTPS only).
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Replies hold private data: neither the browser nor a server in between (Vercel) may keep a copy.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Only your website may call the API with cookies. FRONTEND_ORIGIN can list several, separated by commas.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', mqttConnected: client.connected });
});

app.use('/api/auth', auth.router);
app.use('/api/admin/devices', devices.adminRouter); // must come before /api/admin
app.use('/api/admin', auth.adminRouter);
app.use('/api/devices', devices.router); // every device route requires login and checks ownership
app.use('/api/devices', limits.router); // limits and alerts (same ownership rules)

// ---------- MQTT connection (EMQX, TLS on port 8883) ----------
const options = {
  username: process.env.MQTT_USERNAME,
  password: process.env.MQTT_PASSWORD,
  reconnectPeriod: 5000, // retry every 5 seconds if the connection drops
};

// Only needed if you get a certificate error with EMQX Serverless.
if (process.env.MQTT_CA_PATH) {
  options.ca = fs.readFileSync(process.env.MQTT_CA_PATH);
}

const client = mqtt.connect(process.env.MQTT_URL, options);

client.on('connect', () => {
  console.log('Connected to EMQX');
  client.subscribe(['devices/+/readings', 'devices/+/status'], (err, granted) => {
    if (err) {
      console.error('Subscribe failed:', err.message);
      return;
    }
    granted.forEach((g) => {
      if (g.qos === 128) {
        console.error(`Subscription to ${g.topic} was refused (check permissions)`);
      } else {
        console.log(`Subscribed to ${g.topic}`);
      }
    });
  });
});

// Messages of one device are handled one after the other. Side by side, a newer reading could overtake an older one
// and leave the alerts wrong.
const queues = new Map(); // deviceCode -> the work that is still going on
function inOrder(deviceCode, work) {
  const done = (queues.get(deviceCode) || Promise.resolve()).then(work).finally(() => {
    if (queues.get(deviceCode) === done) queues.delete(deviceCode);
  });
  queues.set(deviceCode, done);
}

// Says in the log which fields of a message were not saved, at most once an hour for each field
const WARN_AGAIN_MS = 60 * 60 * 1000;
const warnedAt = new Map(); // "deviceCode/field" -> time
function warnIgnored(deviceCode, reading, now) {
  for (const [field, value] of db.splitReading(reading).ignored) {
    const key = `${deviceCode}/${field}`;
    if (now - warnedAt.get(key) < WARN_AGAIN_MS) continue;
    warnedAt.set(key, now.getTime());
    const short = (part) => JSON.stringify(part).slice(0, 60);
    const hint = typeof value === 'string' ? ' If this is a sensor, the device must send the number without quotes.' : '';
    console.warn(`Ignored ${short(field)} from ${deviceCode}: ${short(value)} is not a number.${hint}`);
  }
}

// arrivedAt = when the message came in, which can be a moment before its turn
// kept = an old message that the broker kept, and hands out again each time the backend connects
async function handleReading(deviceCode, text, arrivedAt, kept) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    console.warn(`Ignored invalid JSON from ${deviceCode}:`, text);
    return;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    console.warn(`Ignored unexpected reading format from ${deviceCode}`);
    return;
  }

  // Only save readings from devices an admin has registered.
  if (!(await db.deviceExists(deviceCode))) {
    console.warn(`Ignored reading from unregistered device: ${deviceCode}`);
    return;
  }

  warnIgnored(deviceCode, data, arrivedAt);
  const recordedAt = db.readingTime(data.timestamp, arrivedAt);
  if (kept && recordedAt === arrivedAt) {
    console.warn(`Ignored a kept message without a usable time from ${deviceCode}`);
    return;
  }
  const saved = await db.saveReading(deviceCode, data, recordedAt, { kept });
  console.log(`Saved ${saved} values from ${deviceCode}`);

  // A late reading says nothing about now, so it is kept for History and the charts only.
  if (freshness.checkLate(deviceCode, recordedAt, arrivedAt)) return;

  // Open or resolve alerts. A failure here must never lose the reading, which is already saved.
  try {
    const results = await alerts.processReading(deviceCode, data, { recordedAt, arrivedAt });
    for (const { sensor, action } of results) {
      if (action !== 'none') console.log(`Alert ${action}: ${deviceCode} ${sensor}`);
    }
  } catch (err) {
    console.error(`Alert check failed for ${deviceCode}:`, err.message);
  }
}

client.on('message', (topic, payload, packet) => {
  // Topic format: devices/<deviceCode>/<readings|status>
  const [, deviceCode, type] = topic.split('/');
  const text = payload.toString();

  if (type === 'readings') {
    const arrivedAt = new Date();
    inOrder(deviceCode, () =>
      handleReading(deviceCode, text, arrivedAt, packet.retain).catch((err) =>
        console.error(`Failed to save reading from ${deviceCode}:`, err.message)
      )
    );
  } else if (type === 'status') {
    // Status can be plain text ("online" / "offline") or JSON like {"status":"online"}
    let status = text.trim();
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.status) status = parsed.status;
    } catch {
      // plain text is fine
    }
    devices.setMqttStatus(deviceCode, status);
    console.log(`Status of ${deviceCode}: ${status}`);
  }
});

client.on('reconnect', () => console.log('Reconnecting to EMQX...'));
client.on('close', () => console.log('MQTT connection closed'));
client.on('error', (err) => console.error('MQTT error:', err.message));

// ---------- Start the server ----------
const port = process.env.PORT || 3000;
let server;

db.testConnection()
  .then(() => {
    console.log('Connected to Supabase');
    server = app.listen(port, () => {
      console.log(`Backend running on port ${port}`);
    });
  })
  .catch((err) => {
    console.error('Could not connect to the database:', err.message);
    process.exit(1);
  });

// ---------- Shut down cleanly ----------
// Ctrl+C sends SIGINT. Render sends SIGTERM when a new version is ready, and ends the process 30 seconds later.
const STOP_WITHIN_MS = 20 * 1000;
let stopping = false;

async function shutDown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`Shutting down (${signal})...`);
  setTimeout(() => {
    console.error('Some work did not finish in time. Stopping anyway.');
    process.exit(1);
  }, STOP_WITHIN_MS).unref();

  try {
    // No new messages and no new requests. Then finish what has started, and close the database last.
    await Promise.all([
      new Promise((resolve) => client.end(false, resolve)),
      new Promise((resolve) => (server ? server.close(resolve) : resolve())),
    ]);
    await Promise.all(queues.values());
    await auth.finishWork();
    await db.close();
    console.log('Stopped');
    process.exit(0);
  } catch (err) {
    console.error('Shutting down failed:', err.message);
    process.exit(1);
  }
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
