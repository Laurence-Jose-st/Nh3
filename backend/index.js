require('dotenv').config();
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const mqtt = require('mqtt');
const cookieParser = require('cookie-parser');
const db = require('./db');
const auth = require('./auth');

// ---------- Check required settings ----------
const required = ['MQTT_URL', 'MQTT_USERNAME', 'MQTT_PASSWORD', 'DATABASE_URL', 'JWT_SECRET'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error('Missing values in backend/.env:', missing.join(', '));
  process.exit(1);
}

// ---------- Express server ----------
const app = express();
// Behind a host like Render, trust the proxy so rate limiting sees the real client address.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// Only your website may call the API with cookies. FRONTEND_ORIGIN can list several, separated by commas.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use('/api/auth', auth.router);
app.use('/api/admin', auth.adminRouter);

// Device status (online/offline) is kept in memory for now.
const deviceStatus = {}; // deviceCode -> { status, updatedAt }

app.get('/health', (req, res) => {
  res.json({ status: 'ok', mqttConnected: client.connected });
});

app.get('/api/devices', async (req, res) => {
  try {
    const devices = await db.listDevices();
    res.json(
      devices.map((d) => ({
        deviceCode: d.device_code,
        name: d.name,
        location: d.location,
        status: deviceStatus[d.device_code] || null,
      }))
    );
  } catch (err) {
    console.error('GET /api/devices failed:', err.message);
    res.status(500).json({ error: 'Could not load devices' });
  }
});

app.get('/api/devices/:code/latest', async (req, res) => {
  try {
    const latest = await db.getLatest(req.params.code);
    if (Object.keys(latest).length === 0) {
      return res.status(404).json({ error: 'No readings for this device yet' });
    }
    res.json({
      deviceCode: req.params.code,
      status: deviceStatus[req.params.code] || null,
      latest,
    });
  } catch (err) {
    console.error('GET latest failed:', err.message);
    res.status(500).json({ error: 'Could not load readings' });
  }
});

// Example: /api/devices/NH3-SIM-001/history?sensor=temp&from=2026-12-20&limit=100
app.get('/api/devices/:code/history', async (req, res) => {
  try {
    const { sensor, from, to, limit } = req.query;
    const rows = await db.getHistory(req.params.code, { sensor, from, to, limit });
    res.json(rows);
  } catch (err) {
    console.error('GET history failed:', err.message);
    res.status(400).json({ error: 'Could not load history (check the date format)' });
  }
});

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

async function handleReading(deviceCode, text) {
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

  // Only save readings from devices registered in the database.
  if (!(await db.deviceExists(deviceCode))) {
    console.warn(`Ignored reading from unregistered device: ${deviceCode}`);
    return;
  }

  const saved = await db.saveReading(deviceCode, data);
  console.log(`Saved ${saved} values from ${deviceCode}`);
}

client.on('message', (topic, payload) => {
  // Topic format: devices/<deviceCode>/<readings|status>
  const [, deviceCode, type] = topic.split('/');
  const text = payload.toString();

  if (type === 'readings') {
    handleReading(deviceCode, text).catch((err) =>
      console.error(`Failed to save reading from ${deviceCode}:`, err.message)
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
    deviceStatus[deviceCode] = { status, updatedAt: new Date().toISOString() };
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
process.on('SIGINT', () => {
  console.log('Shutting down...');
  client.end(false, async () => {
    await db.close();
    if (server) server.close(() => process.exit(0));
    else process.exit(0);
  });
});
