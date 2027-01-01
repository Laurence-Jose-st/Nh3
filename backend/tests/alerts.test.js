// Limits and alerts
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend } = require('./helpers/backend');

let app;
let browser;
let user;
before(async () => {
  app = await startBackend();
  ({ browser, user } = await app.signedIn());
});
after(() => app.stop());

// A device of this user with limits 20 to 30 for temp
async function device(code, limit = { min: 20, max: 30 }) {
  await app.createDevice(code, { owner: user, readings: false });
  if (limit) assert.equal((await setLimit(code, limit)).status, 200);
  return code;
}
const setLimit = (code, limit, sensor = 'temp') => browser.put(`/api/devices/${code}/limits/${sensor}`, limit);
const alertsOf = async (code, query = '') => (await browser.get(`/api/devices/${code}/alerts${query}`)).body;
const send = async (code, ...temps) => {
  for (const temp of temps) await app.publish(code, { temp });
};

// ---------- Limits ----------
test('limits are saved per device and sensor, and one side is enough', async () => {
  await device('NH3-L1', null);
  await device('NH3-L2', null);
  await setLimit('NH3-L1', { min: 20, max: 30 });
  await setLimit('NH3-L1', { min: '', max: '8.5' }, 'ph');
  const { limits } = (await browser.get('/api/devices/NH3-L1/limits')).body;
  assert.deepEqual([limits.temp.min, limits.temp.max], [20, 30]);
  assert.deepEqual([limits.ph.min, limits.ph.max], [null, 8.5]);
  assert.deepEqual((await browser.get('/api/devices/NH3-L2/limits')).body.limits, {});
});

test('limits that make no sense are refused', async () => {
  const code = await device('NH3-L3', null);
  for (const bad of [{}, { min: null, max: null }, { min: 30, max: 20 }, { min: 20, max: 20 }, { max: 'hot' }, { max: 1e10 }, { max: [5] }]) {
    assert.equal((await setLimit(code, bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await setLimit(code, { max: 1 }, 'bad-name')).status, 400);
  assert.equal((await browser.delete(`/api/devices/${code}/limits/temp`)).status, 404, 'nothing to remove');
});

// ---------- One alert per excursion ----------
test('one excursion is one alert, with its peak, until the value is back inside', async () => {
  const code = await device('NH3-A1');
  await send(code, 25, 31, 35, 32);
  let { alerts, openCount } = await alertsOf(code);
  assert.deepEqual([alerts.length, openCount], [1, 1]);
  assert.deepEqual(
    [alerts[0].direction, alerts[0].limit, alerts[0].triggerValue, alerts[0].peakValue, alerts[0].resolvedAt],
    ['high', 30, 31, 35, null]
  );
  await send(code, 29.9); // inside, but too close to the limit to count as back to normal
  assert.equal((await alertsOf(code)).openCount, 1);
  await send(code, 25);
  ({ alerts, openCount } = await alertsOf(code));
  assert.deepEqual([alerts.length, openCount, alerts[0].resolvedValue], [1, 0, 25]);
  await send(code, 31);
  assert.equal((await alertsOf(code)).alerts.length, 2, 'the next excursion is a new alert');
});

test('a jump from too high to too low closes one alert and opens another', async () => {
  const code = await device('NH3-A2');
  await send(code, 31, 10);
  const { alerts, openCount } = await alertsOf(code);
  assert.equal(openCount, 1);
  assert.deepEqual(alerts.map((a) => [a.direction, Boolean(a.resolvedAt)]), [['low', false], ['high', true]]);
});

test('messages arriving at the same moment open only one alert', async () => {
  const code = await device('NH3-A3');
  await Promise.all([31, 32, 33].map((temp) => app.publish(code, { temp })));
  assert.equal((await alertsOf(code)).alerts.length, 1);
});

// ---------- Late readings: measured more than 2 minutes before they arrived ----------
const MINUTE = 60 * 1000;
const sendLate = (code, temp, lateMs) => app.publish(code, { temp, timestamp: new Date(Date.now() - lateMs).toISOString() });

test('a late reading is saved, but opens no alert', async () => {
  const code = await device('NH3-LATE1');
  await send(code, 25);
  await sendLate(code, 35, 3 * 60 * MINUTE);
  await sendLate(code, 36, 2 * MINUTE + 5000);
  assert.deepEqual((await alertsOf(code)).alerts, []);
  const values = (await browser.get(`/api/devices/${code}/history`)).body.rows.map((row) => row.values.temp);
  assert.deepEqual(values, [25, 36, 35], 'History has all three');
});

test('a late reading neither closes an open alert nor changes its peak', async () => {
  const code = await device('NH3-LATE2');
  await send(code, 35);
  await sendLate(code, 25, 3 * 60 * MINUTE);
  await sendLate(code, 50, 3 * 60 * MINUTE);
  const { alerts, openCount } = await alertsOf(code);
  assert.deepEqual([alerts.length, openCount, alerts[0].peakValue], [1, 1, 35]);
});

test('a reading up to 2 minutes old still counts', async () => {
  const code = await device('NH3-LATE3');
  await sendLate(code, 35, 110 * 1000);
  assert.equal((await alertsOf(code)).openCount, 1);
});

test('saving limits does not open an alert for a late reading', async () => {
  const code = await device('NH3-LATE4', null);
  await sendLate(code, 35, 10 * MINUTE);
  await setLimit(code, { max: 30 });
  assert.deepEqual((await alertsOf(code)).alerts, []);
  await send(code, 25);
  await sendLate(code, 35, 10 * MINUTE);
  await setLimit(code, { max: 20 });
  assert.equal((await alertsOf(code)).alerts[0].peakValue, 25, 'the newest reading that was on time is used');
});

test('messages that arrive together are handled in order', async () => {
  for (let i = 0; i < 5; i += 1) {
    const code = await device(`NH3-ORDER${i}`);
    await Promise.all([35, 25, 36, 24].map((temp) => app.publish(code, { temp })));
    const { alerts, openCount } = await alertsOf(code);
    assert.deepEqual([alerts.map((a) => a.peakValue), openCount], [[36, 35], 0]);
  }
});

test('a reading that arrives after a newer one does not change the alert', async () => {
  const code = await device('NH3-SWAP');
  await sendLate(code, 35, 1000);
  await sendLate(code, 25, 30 * 1000);
  assert.equal((await alertsOf(code)).openCount, 1);
});

test('a broken message does not hold up the next ones', async () => {
  const code = await device('NH3-BROKEN');
  await Promise.all(['{', { temp: 1e300 }, { temp: 35 }].map((message) => app.publish(code, message)));
  assert.equal((await alertsOf(code)).openCount, 1);
});

test('a device that keeps sending late readings is reported in the log, at most once an hour', async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const warnings = (code) => app.logs.filter((line) => line.includes(code) && /only late readings/.test(line));
  const code = await device('NH3-CLOCK');
  const healthy = await device('NH3-CATCHUP');
  await sendLate(code, 25, 5 * MINUTE);
  await sendLate(healthy, 25, 5 * MINUTE);
  mock.timers.tick(MINUTE);
  await sendLate(code, 25, 5 * MINUTE);
  await send(healthy, 25); // it was only sending what it had saved up
  assert.equal(warnings(code).length, 0, 'not at once');

  mock.timers.tick(MINUTE + 1000);
  await sendLate(code, 25, 5 * MINUTE);
  await sendLate(healthy, 25, 5 * MINUTE);
  assert.equal(warnings(code).length, 1);
  assert.match(warnings(code)[0], /5 minutes.*no alerts.*clock/);
  mock.timers.tick(30 * MINUTE);
  await sendLate(code, 25, 5 * MINUTE);
  assert.equal(warnings(code).length, 1);
  mock.timers.tick(31 * MINUTE);
  await sendLate(code, 25, 5 * MINUTE);
  assert.equal(warnings(code).length, 2);
  assert.equal(warnings(healthy).length, 0);
});

test('a value that is not a number is ignored, and the log says which one and why, at most once an hour', async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const warnings = (code) => app.logs.filter((line) => line.includes(code) && /not a number/.test(line));
  const code = await device('NH3-TEXT');
  const message = { temp: '35.1', ph: null, humidity: 60, timestamp: new Date().toISOString() };
  await app.publish(code, message);
  assert.equal(warnings(code).length, 2);
  assert.match(warnings(code)[0], /"temp".*"35\.1".*without quotes/);
  assert.match(warnings(code)[1], /"ph".*null/);
  assert.doesNotMatch(warnings(code)[1], /quotes/);
  const { rows } = await app.query('select sensor_type from readings where device_code = $1', [code]);
  assert.deepEqual(rows.map((row) => row.sensor_type), ['humidity'], 'the other values are saved');
  assert.equal((await alertsOf(code)).alerts.length, 0);

  // Not again for the same value, but at once for another one
  mock.timers.tick(30 * MINUTE);
  await app.publish(code, { temp: '35.2', chlorine: 'ERROR\nfake line '.repeat(20) });
  assert.equal(warnings(code).length, 3);
  assert.ok(!warnings(code)[2].includes('\n') && warnings(code)[2].length < 250, 'one short line');
  mock.timers.tick(31 * MINUTE);
  await app.publish(code, { temp: '35.3' });
  assert.equal(warnings(code).length, 4);

  // Unregistered devices cannot fill the log this way
  await app.publish('NH3-NOBODY', { temp: '35.1' });
  assert.equal(warnings('NH3-NOBODY').length, 0);
});

test('exactly at the limit, or without limits, there is no alert', async () => {
  const code = await device('NH3-A4');
  await send(code, 20, 30);
  await app.publish(code, { ph: 99 });
  assert.equal((await alertsOf(code)).alerts.length, 0);
});

test('changing or removing limits updates the alert at once', async () => {
  const code = await device('NH3-A5');
  await send(code, 28);
  await setLimit(code, { max: 25 });
  assert.equal((await alertsOf(code)).openCount, 1);
  await setLimit(code, { max: 40 });
  assert.equal((await alertsOf(code)).openCount, 0);
  await setLimit(code, { max: 25 });
  assert.equal((await alertsOf(code)).openCount, 1);
  assert.equal((await browser.delete(`/api/devices/${code}/limits/temp`)).status, 204);
  assert.equal((await alertsOf(code)).openCount, 0);
});

test('past the limit by up to 10% of the range is a warning, further is critical; the list can be filtered', async () => {
  const code = await device('NH3-A6');
  await send(code, 31, 25, 31.1, 25);
  assert.deepEqual((await alertsOf(code)).alerts.map((a) => a.severity), ['critical', 'warning']);
  const critical = await alertsOf(code, '?page=1&severity=critical');
  assert.deepEqual([critical.total, critical.alerts[0].peakValue], [1, 31.1]);
  const far = await alertsOf(code, '?page=99&pageSize=1');
  assert.deepEqual([far.page, far.totalPages, far.alerts.length], [2, 2, 1]);
  assert.equal((await browser.get(`/api/devices/${code}/alerts?page=1&severity=bad`)).status, 400);
});
