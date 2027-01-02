// Starts the real backend for tests, cut off from the outside world:
//   dotenv        does nothing, so backend/.env is never opened
//   pg            is a temporary in-memory Postgres (pglite) loaded with schema.sql
//   mqtt          is a fake client; publish() plays the part of a device
//   Gmail         is caught in fetch(); the emails land in "outbox"
// Everything else (routes, SQL, rate limits, cookies, email templates) is the real code.
//
// Each test file runs in its own process, so call startBackend() once per file.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { EventEmitter } = require('events');

const BACKEND = path.join(__dirname, '..', '..');
const PASSWORD = 'Passw0rd1';

// Made-up values. None of them works anywhere.
const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '0', // any free port
  MQTT_URL: 'mqtts://mqtt.invalid:8883',
  MQTT_USERNAME: 'test',
  MQTT_PASSWORD: 'test',
  DATABASE_URL: 'postgresql://test:test@db.invalid:5432/test',
  JWT_SECRET: 'test-only-secret',
  FRONTEND_ORIGIN: 'http://localhost:5173',
  APP_URL: 'http://localhost:5173',
  MAIL_MODE: 'gmail',
  GMAIL_CLIENT_ID: 'test',
  GMAIL_CLIENT_SECRET: 'test',
  GMAIL_REFRESH_TOKEN: 'test',
  GMAIL_SENDER: 'sender@example.com',
};
// Optional settings: removed, so the defaults in the code are what gets tested
const OPTIONAL_ENV = [
  'MQTT_CA_PATH', 'DATABASE_SSL', 'JWT_ISSUER', 'JWT_AUDIENCE', 'ACCESS_TOKEN_TTL', 'REFRESH_TOKEN_DAYS',
  'SESSION_TOKEN_HOURS', 'COOKIE_SAMESITE', 'ONLINE_WINDOW_SECONDS', 'OFFLINE_GRACE_SECONDS', 'EXPECTED_SENSORS',
  'EXPORT_MAX_ROWS', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'TRUST_PROXY_HOPS', 'PROXY_SECRET', 'PROXY_CHECK',
];

function setEnv(overrides) {
  for (const name of OPTIONAL_ENV) delete process.env[name];
  Object.assign(process.env, TEST_ENV, overrides);
}

// Makes require(name) return a stand-in
function replaceModule(name, exports) {
  const file = require.resolve(name, { paths: [BACKEND] });
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}

// ---------- Database ----------
async function createDatabase() {
  const { PGlite, types } = require('@electric-sql/pglite');
  const { prepareValue } = require('pg/lib/utils');
  // Same conversions as the pg package: bigint comes back as text, parameters go in as text
  const lite = await PGlite.create({ parsers: { [types.INT8]: (value) => value } });
  await lite.exec(fs.readFileSync(path.join(BACKEND, 'schema.sql'), 'utf8'));
  const asIs = new Proxy({}, { get: () => (value) => value, has: () => true });

  const state = { pending: 0, poolOptions: null, closed: false };
  async function query(text, params = []) {
    state.pending += 1;
    try {
      const result = await lite.query(text, params.map((value) => prepareValue(value)), { serializers: asIs });
      const count = result.fields.length > 0 ? result.rows.length : result.affectedRows;
      return { rows: result.rows, rowCount: count };
    } finally {
      state.pending -= 1;
    }
  }
  class Pool {
    constructor(options) {
      state.poolOptions = options;
    }
    on() {}
    query(text, params) {
      return query(text, params);
    }
    async end() {
      state.closed = true;
    }
  }
  replaceModule('dotenv', { config: () => ({ parsed: {} }) });
  replaceModule('pg', { Pool });
  return { query, state, close: () => lite.close() };
}

// ---------- Email ----------
function parseEmail(raw) {
  const message = Buffer.from(raw, 'base64url').toString('utf8');
  const header = (name) => (message.match(new RegExp(`^${name}: (.*)$`, 'm')) || [])[1];
  const body = message.split('Content-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0];
  const text = Buffer.from(body, 'base64').toString('utf8');
  return { to: header('To'), subject: header('Subject'), text, token: (text.match(/token=([0-9a-f]{64})/) || [])[1] };
}

// gmail.fail = true makes sending fail; gmail.delayMs makes it slow
function catchGmail() {
  const outbox = [];
  const gmail = { fail: false, delayMs: 0, pending: 0 };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const { hostname } = new URL(url);
    if (hostname === '127.0.0.1') return realFetch(url, options);
    gmail.pending += 1;
    try {
      return await googleReply(hostname, options);
    } finally {
      gmail.pending -= 1;
    }
  };
  async function googleReply(hostname, options) {
    if (hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'test', expires_in: 3600 });
    if (hostname === 'gmail.googleapis.com') {
      if (gmail.delayMs) await new Promise((resolve) => setTimeout(resolve, gmail.delayMs));
      if (gmail.fail) return Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
      outbox.push(parseEmail(JSON.parse(options.body).raw));
      return Response.json({ id: 'test' });
    }
    throw new Error(`Tests must not reach ${hostname}`);
  }
  return { outbox, gmail };
}

// The backend logs a lot. Keep it out of the test report, but available to check.
function catchLogs() {
  const logs = [];
  for (const level of ['log', 'warn', 'error']) console[level] = (...args) => logs.push(args.join(' '));
  return logs;
}

// ---------- The whole backend ----------
async function startBackend({ env = {} } = {}) {
  setEnv(env);
  const database = await createDatabase();
  const { outbox, gmail } = catchGmail();
  const logs = catchLogs();

  // Real hashing at cost 12 would make the tests slow. The cost the code asked for is kept in hashCosts.
  const bcrypt = require('bcryptjs');
  const hashCosts = [];
  replaceModule('bcryptjs', {
    ...bcrypt,
    compare: bcrypt.compare,
    hash: (value, cost) => (hashCosts.push(cost), bcrypt.hash(value, 4)),
    hashSync: (value, cost) => (hashCosts.push(cost), bcrypt.hashSync(value, 4)),
  });
  const passwordHash = bcrypt.hashSync(PASSWORD, 4);

  const mqtt = new EventEmitter();
  Object.assign(mqtt, { connected: true, subscriptions: [], subscribe: (topics, done) => (mqtt.subscriptions.push(...topics), done(null, [])), end() {} });
  const mqttConnect = [];
  replaceModule('mqtt', { connect: (...args) => (mqttConnect.push(args), mqtt) });

  // index.js does not export its app or server, so catch them when it starts to listen
  const createServer = http.createServer;
  const listening = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The backend did not start:\n${logs.join('\n')}`)), 20000);
    http.createServer = (app, ...rest) => {
      const server = createServer(app, ...rest);
      // Lets each test client have its own address (X-Forwarded-For), so rate limits do not mix between tests.
      // With NODE_ENV=production the backend's own setting is tested.
      if (process.env.NODE_ENV !== 'production') app.set('trust proxy', 1);
      server.once('listening', () => (clearTimeout(timer), resolve(server)));
      return server;
    };
  });
  require(path.join(BACKEND, 'index.js'));
  const server = await listening;
  http.createServer = createServer;
  const base = `http://127.0.0.1:${server.address().port}`;

  let clients = 0;
  let accounts = 0;
  const query = database.query;

  // A browser: keeps the cookie and the access token, and has its own network address
  function client({ ip } = {}) {
    clients += 1;
    const self = {
      ip: ip || `10.0.${Math.floor(clients / 250)}.${(clients % 250) + 1}`,
      cookie: null, // value of refresh_token, or null
      setCookie: '', // the last Set-Cookie header
      token: null,
      async send(method, url, body, headers = {}) {
        const start = performance.now();
        const res = await fetch(base + url, {
          method,
          headers: {
            'x-forwarded-for': self.ip,
            'x-requested-with': 'fetch',
            ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
            ...(self.cookie ? { cookie: `refresh_token=${self.cookie}` } : {}),
            ...(self.token ? { authorization: `Bearer ${self.token}` } : {}),
            ...headers,
          },
          body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        });
        const [setCookie] = res.headers.getSetCookie();
        if (setCookie) {
          self.setCookie = setCookie;
          self.cookie = setCookie.match(/^refresh_token=([^;]*)/)[1] || null;
        }
        const text = await res.text();
        const ms = performance.now() - start; // how long the person waited
        await settle(); // the backend may still be sending an email after its reply
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // not JSON (a CSV file, or an empty reply)
        }
        if (json && json.accessToken) self.token = json.accessToken;
        return { status: res.status, headers: res.headers, text, body: json, ms };
      },
      get: (url, headers) => self.send('GET', url, undefined, headers),
      post: (url, body = {}, headers) => self.send('POST', url, body, headers),
      put: (url, body = {}) => self.send('PUT', url, body),
      delete: (url) => self.send('DELETE', url),
      login: (email, { password = PASSWORD, remember } = {}) => self.post('/api/auth/login', { email, password, remember }),
      refresh: () => self.post('/api/auth/refresh'),
    };
    return self;
  }

  async function createUser({ email, role = 'user', verified = true, mustChangePassword = false } = {}) {
    accounts += 1;
    const { rows } = await query(
      `insert into users (email, password_hash, role, must_change_password, email_verified_at)
       values ($1, $2, $3, $4, case when $5::boolean then now() end) returning *`,
      [email || `person${accounts}@example.com`, passwordHash, role, mustChangePassword, verified]
    );
    return rows[0];
  }

  // A new account that is already signed in. Returns { user, browser }
  async function signedIn(options = {}) {
    const user = await createUser(options);
    const browser = client();
    const res = await browser.login(user.email, { remember: options.remember });
    if (res.status !== 200) throw new Error(`Sign in failed: ${res.status} ${res.text}`);
    return { user, browser };
  }

  const ALL_SENSORS = { temp: 28, ph: 7.2, ammonia: 0.1, humidity: 60, chlorine: 0.5 };

  // owner = a user row, who linked the device 30 days ago. readings = false for a device that never sent anything.
  async function createDevice(code, { owner, readings = ALL_SENSORS, ageSeconds = 1 } = {}) {
    await query('insert into devices (device_code) values ($1)', [code]);
    if (owner) {
      await query("insert into user_devices (user_id, device_code, linked_at) values ($1, $2, now() - interval '30 days')", [owner.id, code]);
    }
    if (readings) await addReading(code, readings, ageSeconds);
    return code;
  }

  async function addReading(code, values, ageSeconds = 1) {
    const at = new Date(Date.now() - ageSeconds * 1000);
    for (const [sensor, value] of Object.entries(values)) {
      await query(
        `insert into readings (device_code, sensor_type, value, recorded_at, created_at)
         values ($1, $2, $3, $4, now() - make_interval(secs => $5))`,
        [code, sensor, value, at, ageSeconds]
      );
    }
  }

  // Waits until the backend has finished its database work and its emails
  async function settle() {
    for (let quiet = 0; quiet < 10; ) {
      await new Promise((resolve) => setImmediate(resolve));
      quiet = database.state.pending + gmail.pending === 0 ? quiet + 1 : 0;
    }
  }

  // A device sends a message. payload is an object (sent as JSON) or raw text.
  // retain: an old message that the broker kept, and hands out again when the backend connects.
  async function publish(code, payload, type = 'readings', { retain = false } = {}) {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    mqtt.emit('message', `devices/${code}/${type}`, Buffer.from(text), { retain });
    await settle();
  }

  async function stop() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve)); // also fine when it has stopped already
    await database.close();
  }

  return {
    query, client, createUser, signedIn, createDevice, addReading, publish, outbox, gmail, logs, hashCosts, mqtt, mqttConnect,
    poolOptions: () => database.state.poolOptions,
    databaseClosed: () => database.state.closed,
    // Moves saved times into the past, to test what happens later without waiting
    age: (table, column, where, params, seconds) =>
      query(`update ${table} set ${column} = ${column} - make_interval(secs => ${Number(seconds)}) where ${where}`, params),
    emailsTo: (address) => outbox.filter((mail) => mail.to === address),
    stop,
  };
}

// ---------- A script from backend/scripts ----------
// Runs the seed script against a fresh database. Returns { query, logs, run(env) }.
async function prepareSeedScript() {
  setEnv({});
  const database = await createDatabase();
  const logs = catchLogs();
  const script = path.join(BACKEND, 'scripts', 'seed-admin.js');
  async function run(env) {
    setEnv(env);
    database.state.closed = false;
    process.exitCode = undefined;
    logs.length = 0;
    delete require.cache[require.resolve(script)];
    delete require.cache[require.resolve(path.join(BACKEND, 'db.js'))];
    require(script);
    while (!database.state.closed) await new Promise((resolve) => setTimeout(resolve, 5));
    const failed = process.exitCode === 1;
    process.exitCode = undefined;
    return { failed, output: logs.join('\n') };
  }
  return { query: database.query, run, stop: database.close };
}

module.exports = { startBackend, prepareSeedScript, BACKEND, PASSWORD };
