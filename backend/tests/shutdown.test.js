// Stopping the server: Render sends SIGTERM when a new version is ready, Ctrl+C sends SIGINT
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend, PASSWORD } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());

const soon = () => new Promise((resolve) => setTimeout(resolve, 50));

// Makes one function of a module wait until release() is called
function hold(module, name) {
  const original = module[name];
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const held = { started: 0, release };
  module[name] = async (...args) => {
    held.started += 1;
    await gate;
    return original(...args);
  };
  return held;
}

// One test, because a server stops only once
test('SIGTERM and Ctrl+C let the work in progress finish, and work that hangs cannot keep the server running', async () => {
  const exit = mock.method(process, 'exit', () => {});
  const codes = () => exit.mock.calls.map((call) => call.arguments[0]);
  let brokerLeft = 0;
  app.mqtt.end = (force, done) => {
    brokerLeft += 1;
    done();
  };
  const limits = [];
  const realSetTimeout = global.setTimeout;

  const db = require('../db');
  const mailer = require('../mailer');
  const user = await app.createUser();
  await app.createDevice('NH3-STOP', { readings: false });

  // In progress: an email after its reply, a reading, and a sign-in
  const email = hold(mailer, 'sendMail');
  assert.equal((await app.client().post('/api/auth/signup', { email: 'late@example.com', password: PASSWORD })).status, 201);
  while (!email.started) await soon();
  const reading = hold(db, 'saveReading');
  app.mqtt.emit('message', 'devices/NH3-STOP/readings', Buffer.from(JSON.stringify({ temp: 27 })), {});
  while (!reading.started) await soon();
  const query = hold(db, 'query');
  const signIn = app.client().login(user.email);
  while (!query.started) await soon();

  // The signal arrives, twice
  assert.ok(process.listeners('SIGINT').includes(process.listeners('SIGTERM')[0]), 'Ctrl+C does the same');
  global.setTimeout = (work, ms, ...rest) => {
    if (ms >= 1000) limits.push({ work, ms });
    return realSetTimeout(work, ms, ...rest);
  };
  process.emit('SIGTERM');
  process.emit('SIGTERM');
  global.setTimeout = realSetTimeout;
  await soon();
  assert.equal(brokerLeft, 1, 'leaves the broker at once, and only once');
  await assert.rejects(app.client().get('/health'), 'takes no new requests');
  assert.deepEqual(codes(), []);
  assert.equal(app.databaseClosed(), false);

  // Hanging work: Render would end the process after 30 seconds, so it has to stop by itself before that
  assert.equal(limits.length, 1);
  assert.ok(limits[0].ms < 30000, `${limits[0].ms} ms`);
  limits[0].work();
  assert.deepEqual(codes(), [1]);

  // Work that does finish
  query.release();
  assert.equal((await signIn).status, 200);
  await soon();
  assert.equal(app.databaseClosed(), false, 'the reading is not saved yet');
  reading.release();
  await soon();
  assert.equal(app.databaseClosed(), false, 'the email is not sent yet');
  email.release();
  while (codes().length < 2) await soon();
  assert.deepEqual(codes(), [1, 0]);
  assert.equal(app.databaseClosed(), true);
  assert.equal(app.emailsTo('late@example.com').length, 1);
  const { rows } = await app.query("select value from readings where device_code = 'NH3-STOP'");
  assert.deepEqual(rows.map((row) => Number(row.value)), [27]);
  exit.mock.restore();
});
