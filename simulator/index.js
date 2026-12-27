require('dotenv').config();
const fs = require('fs');
const mqtt = require('mqtt');

// ---------- Check required settings ----------
const required = ['MQTT_URL', 'MQTT_USERNAME', 'MQTT_PASSWORD', 'DEVICE_CODE'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error('Missing values in simulator/.env:', missing.join(', '));
  process.exit(1);
}

const DEVICE_CODE = process.env.DEVICE_CODE; // e.g. NH3-SIM-001
const INTERVAL_MS = Number(process.env.INTERVAL_MS) || 5000; // publish every 5 seconds
const SPIKE_CHANCE = Number(process.env.SPIKE_CHANCE) || 0.05; // 5% of readings go out of range

const READINGS_TOPIC = `devices/${DEVICE_CODE}/readings`;
const STATUS_TOPIC = `devices/${DEVICE_CODE}/status`;

// ---------- Sensor model ----------
// Each sensor drifts slowly around a normal value, like a real sensor.
const sensors = {
  temp:    { value: 28.0, min: 26,  max: 30,  step: 0.2,  spike: 36,  unit: 'C' },
  ph:      { value: 7.2,  min: 6.8, max: 7.8,  step: 0.05, spike: 9.2, unit: '' },
  ammonia: { value: 0.10, min: 0.0, max: 0.25, step: 0.01, spike: 1.2, unit: 'mg/L' },
  humidity: { value: 60, min: 50, max: 68, step: 0.8, spike: 85, unit: '%' },
  chlorine: { value: 0.5, min: 0.2, max: 0.9, step: 0.03, spike: 2.5, unit: 'mg/L' },
};

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function nextReading() {
  const reading = {};
  const spiking = Math.random() < SPIKE_CHANCE;
  // When spiking, push one random sensor out of its safe range.
  const spikeKey = spiking
    ? Object.keys(sensors)[Math.floor(Math.random() * Object.keys(sensors).length)]
    : null;

  for (const [name, s] of Object.entries(sensors)) {
    // Small random drift, kept inside the normal range
    s.value = clamp(s.value + (Math.random() - 0.5) * 2 * s.step, s.min, s.max);
    reading[name] = name === spikeKey ? s.spike : s.value;
    reading[name] = Number(reading[name].toFixed(2));
  }
  reading.timestamp = new Date().toISOString();
  return reading;
}

// ---------- MQTT connection (EMQX, TLS on port 8883) ----------
const options = {
  username: process.env.MQTT_USERNAME,
  password: process.env.MQTT_PASSWORD,
  reconnectPeriod: 5000,
  // Last Will: the broker publishes "offline" if the simulator disconnects unexpectedly.
  will: {
    topic: STATUS_TOPIC,
    payload: 'offline',
    qos: 1,
    retain: true,
  },
};

// Only needed if you get a certificate error with EMQX Serverless.
if (process.env.MQTT_CA_PATH) {
  options.ca = fs.readFileSync(process.env.MQTT_CA_PATH);
}

const client = mqtt.connect(process.env.MQTT_URL, options);
let timer = null;

client.on('connect', () => {
  console.log(`Simulator connected as ${DEVICE_CODE}`);
  client.publish(STATUS_TOPIC, 'online', { qos: 1, retain: true });

  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    const reading = nextReading();
    client.publish(READINGS_TOPIC, JSON.stringify(reading), { qos: 0 }, (err) => {
      if (err) console.error('Publish failed:', err.message);
    });
    console.log('Published', reading);
  }, INTERVAL_MS);
});

client.on('reconnect', () => console.log('Reconnecting to EMQX...'));
client.on('close', () => console.log('MQTT connection closed'));
client.on('error', (err) => console.error('MQTT error:', err.message));

// ---------- Stop cleanly (Ctrl+C) ----------
// A clean disconnect does not trigger the Last Will, so we publish "offline" ourselves.
process.on('SIGINT', () => {
  console.log('Stopping simulator...');
  if (timer) clearInterval(timer);
  client.publish(STATUS_TOPIC, 'offline', { qos: 1, retain: true }, () => {
    client.end(false, () => process.exit(0));
  });
});
