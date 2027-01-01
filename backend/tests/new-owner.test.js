// When a device gets a new owner, the data of the previous owner is hidden, not deleted
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend } = require('./helpers/backend');

let app;
let admin;
before(async () => {
  app = await startBackend();
  admin = (await app.signedIn({ role: 'admin' })).browser;
});
after(() => app.stop());

const HEALTHY = { temp: 25, ph: 7, ammonia: 0.1, humidity: 60, chlorine: 0.5 };
const HOUR = 3600;
const read = async (browser, code, what) => (await browser.get(`/api/devices/${code}/${what}`)).body;
const setLimit = (browser, code, limit) => browser.put(`/api/devices/${code}/limits/temp`, limit);
const unlink = (code) => admin.delete(`/api/admin/devices/${code}/owner`);
const claim = (browser, code) => browser.post('/api/devices/claim', { deviceCode: code });
const rowsOf = async (table, code) => (await app.query(`select * from ${table} where device_code = $1`, [code])).rows;

// The first owner sets a maximum of 20, so a reading of 40 opens an alert that is still open when the device is
// unlinked. All of that happened an hour ago. Returns the first owner's browser.
async function usedDevice(code) {
  const first = await app.signedIn();
  await app.createDevice(code, { owner: first.user, readings: false });
  await setLimit(first.browser, code, { max: 20 });
  await app.publish(code, { ...HEALTHY, temp: 40 });
  assert.equal((await read(first.browser, code, 'alerts')).openCount, 1);
  await app.age('readings', 'created_at', 'device_code = $1', [code], HOUR);
  await app.age('readings', 'recorded_at', 'device_code = $1', [code], HOUR);
  await app.age('sensor_limits', 'updated_at', 'device_code = $1', [code], HOUR);
  await app.age('alerts', 'opened_at', 'device_code = $1', [code], HOUR);
  return first.browser;
}

// Gives the device to a new person, who linked it half a minute ago
async function handOver(code) {
  assert.equal((await unlink(code)).status, 204);
  const second = await app.signedIn();
  assert.equal((await claim(second.browser, code)).status, 201);
  await app.age('user_devices', 'linked_at', 'device_code = $1', [code], 30);
  return second.browser;
}

test('the new owner sees no readings, limits or alerts of the previous owner', async () => {
  await usedDevice('NH3-N1');
  const owner = await handOver('NH3-N1');
  assert.deepEqual((await read(owner, 'NH3-N1', 'latest')).latest, {});
  assert.equal((await read(owner, 'NH3-N1', 'history')).total, 0);
  assert.deepEqual((await read(owner, 'NH3-N1', 'series?sensor=temp&range=24h')).points, []);
  assert.equal((await owner.get('/api/devices/NH3-N1/export.csv')).text, 'device,timestamp,sensor,value,local time (UTC)\r\n');
  assert.deepEqual((await read(owner, 'NH3-N1', 'limits')).limits, {});
  for (const query of ['alerts', 'alerts?page=1']) {
    const { alerts, openCount } = await read(owner, 'NH3-N1', query);
    assert.deepEqual([alerts.length, openCount], [0, 0], query);
  }
});

test('the new owner sees their own readings, and old limits do not colour them', async () => {
  await usedDevice('NH3-N2');
  const owner = await handOver('NH3-N2');
  await app.publish('NH3-N2', { ...HEALTHY, temp: 41 });
  assert.equal((await read(owner, 'NH3-N2', 'latest')).latest.temp.value, 41);
  const { rows, total } = await read(owner, 'NH3-N2', 'history');
  assert.deepEqual([total, rows[0].values.temp, rows[0].status], [1, 41, 'unset']);
  const { points } = await read(owner, 'NH3-N2', 'series?sensor=temp&range=24h');
  assert.deepEqual(points.map((p) => [p.avg, p.count]), [[41, 1]]);
  assert.equal((await owner.get('/api/devices/NH3-N2/export.csv')).text.trim().split('\r\n').length, 6, 'a title and 5 sensors');
});

test('nothing is deleted: the admin still sees all of it', async () => {
  await usedDevice('NH3-N3');
  await handOver('NH3-N3');
  assert.equal((await read(admin, 'NH3-N3', 'history')).total, 1);
  assert.equal((await read(admin, 'NH3-N3', 'limits')).limits.temp.max, 20);
  const { alerts } = await read(admin, 'NH3-N3', 'alerts');
  assert.deepEqual([alerts.length, alerts[0].peakValue], [1, 40]);
});

test('an open alert of the previous owner is closed when the device is unlinked', async () => {
  await usedDevice('NH3-N4');
  await unlink('NH3-N4');
  const [alert] = await rowsOf('alerts', 'NH3-N4');
  assert.ok(alert.resolved_at);
  assert.equal(alert.resolved_value, null, 'closed because of the unlink, not because the value came back');
  await app.publish('NH3-N4', { ...HEALTHY, temp: 42 });
  assert.equal((await rowsOf('alerts', 'NH3-N4')).length, 1, 'without an owner the old limits raise no alerts');
});

test('an alert that is somehow still open is closed when the device is linked', async () => {
  const code = await app.createDevice('NH3-N5', { readings: HEALTHY });
  await app.query(
    `insert into alerts (device_code, sensor_type, direction, limit_value, trigger_value, peak_value, opened_at)
     values ($1, 'temp', 'high', 20, 40, 40, now() - interval '1 hour')`,
    [code]
  );
  const { browser } = await app.signedIn();
  assert.equal((await claim(browser, code)).status, 201);
  assert.ok((await rowsOf('alerts', code))[0].resolved_at);
});

test('an excursion that is still going on gives the new owner no alert until they set limits, then a new one', async () => {
  await usedDevice('NH3-N6');
  const owner = await handOver('NH3-N6');
  await app.publish('NH3-N6', { ...HEALTHY, temp: 35 });
  assert.equal((await rowsOf('alerts', 'NH3-N6')).length, 1, 'the old limit of 20 no longer counts');

  await setLimit(owner, 'NH3-N6', { max: 30 });
  const { alerts, openCount } = await read(owner, 'NH3-N6', 'alerts');
  assert.deepEqual([alerts.length, openCount], [1, 1]);
  assert.deepEqual([alerts[0].limit, alerts[0].triggerValue, alerts[0].peakValue], [30, 35, 35], 'not the old peak of 40');
  assert.ok(Date.now() - new Date(alerts[0].openedAt) < 60000, 'a new start time');
});

test('saving a limit does not judge a reading from before the device was linked', async () => {
  await usedDevice('NH3-N7'); // its last reading is 40
  const owner = await handOver('NH3-N7');
  await setLimit(owner, 'NH3-N7', { max: 30 });
  assert.equal((await read(owner, 'NH3-N7', 'alerts')).openCount, 0);
});

test('the new owner cannot delete a limit of the previous owner', async () => {
  await usedDevice('NH3-N8');
  const owner = await handOver('NH3-N8');
  assert.equal((await owner.delete('/api/devices/NH3-N8/limits/temp')).status, 404);
  assert.equal((await rowsOf('sensor_limits', 'NH3-N8')).length, 1, 'it is still saved');
});

test('the previous owner loses access, and starts fresh when they link the device again', async () => {
  const first = await usedDevice('NH3-N9');
  await unlink('NH3-N9');
  assert.equal((await first.get('/api/devices/NH3-N9/history')).status, 404);
  assert.equal((await claim(first, 'NH3-N9')).status, 201);
  assert.equal((await read(first, 'NH3-N9', 'history')).total, 0);
});
