// Limits and alerts
const { test, before, after } = require('node:test');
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
