// Devices: who can reach them, linking, online status, history and export
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startBackend } = require('./helpers/backend');

let app;
before(async () => (app = await startBackend()));
after(() => app.stop());

const claim = (browser, deviceCode) => browser.post('/api/devices/claim', { deviceCode });

// Every route of one device
const deviceRoutes = (code) => [
  ['GET', `/api/devices/${code}/latest`],
  ['GET', `/api/devices/${code}/history`],
  ['GET', `/api/devices/${code}/export.csv`],
  ['GET', `/api/devices/${code}/series?sensor=temp`],
  ['GET', `/api/devices/${code}/limits`],
  ['PUT', `/api/devices/${code}/limits/temp`, { max: 30 }],
  ['DELETE', `/api/devices/${code}/limits/temp`],
  ['GET', `/api/devices/${code}/alerts`],
];

// ---------- Ownership ----------
test('the list above covers every device route in the code', () => {
  const { router } = require('../devices');
  const limits = require('../limits').router;
  const inCode = [...router.stack, ...limits.stack]
    .filter((layer) => layer.route && layer.route.path.startsWith('/:code'))
    .flatMap((layer) => Object.keys(layer.route.methods).map((m) => `${m.toUpperCase()} ${layer.route.path}`));
  const listed = deviceRoutes(':code').map(([m, url]) =>
    `${m} ${url.replace('/api/devices', '').split('?')[0].replace('limits/temp', 'limits/:sensor')}`
  );
  assert.deepEqual(listed.sort(), inCode.sort());
});

test('a user cannot reach the device of another user, and cannot tell that it exists', async () => {
  const owner = await app.signedIn();
  const stranger = await app.signedIn();
  await app.createDevice('NH3-OWNED', { owner: owner.user });
  const mine = deviceRoutes('NH3-OWNED');
  const missing = deviceRoutes('NH3-NOT-REAL');
  for (const [index, [method, url, body]] of mine.entries()) {
    const refused = await stranger.browser.send(method, url, body);
    const unknown = await stranger.browser.send(...missing[index]);
    assert.equal(refused.status, 404, `${method} ${url}`);
    assert.deepEqual(refused.body, unknown.body);
    const allowed = await owner.browser.send(method, url, body);
    assert.ok(allowed.status < 300, `${method} ${url} for the owner: ${allowed.status}`);
  }
  assert.deepEqual((await stranger.browser.get('/api/devices')).body, []);
  assert.deepEqual((await owner.browser.get('/api/devices')).body.map((d) => d.deviceCode), ['NH3-OWNED']);
});

// ---------- Linking ----------
test('a device that passes its checks is linked, whatever the capital letters', async () => {
  const { browser } = await app.signedIn();
  await app.createDevice('NH3-GOOD');
  const res = await claim(browser, ' nh3-good ');
  assert.equal(res.status, 201);
  assert.equal(res.body.linked, true);
  assert.deepEqual(res.body.checks.map((c) => c.status), ['pass', 'pass', 'pass']);
  const again = await claim(browser, 'NH3-GOOD');
  assert.deepEqual([again.status, again.body.linked, again.body.alreadyMine], [200, true, true]);
});

test('linking needs a verified email', async () => {
  const { browser, user } = await app.signedIn({ verified: false });
  await app.createDevice('NH3-UNVERIFIED');
  const res = await claim(browser, 'NH3-UNVERIFIED');
  assert.deepEqual([res.status, res.body.code], [403, 'email_not_verified']);
  await app.query('update users set email_verified_at = now() where id = $1', [user.id]);
  assert.equal((await claim(browser, 'NH3-UNVERIFIED')).status, 201, 'works at once, without signing in again');
});

test('a device has one owner; a taken code looks the same as an unknown one', async () => {
  const owner = await app.signedIn();
  const other = await app.signedIn();
  await app.createDevice('NH3-TAKEN', { owner: owner.user });
  const taken = await claim(other.browser, 'NH3-TAKEN');
  const unknown = await claim(other.browser, 'NH3-UNKNOWN');
  assert.equal(taken.body.linked, false);
  assert.deepEqual(taken.body.checks, unknown.body.checks);
});

test('two people linking the same device at the same moment: only one gets it', async () => {
  const people = [await app.signedIn(), await app.signedIn()];
  await app.createDevice('NH3-RACE');
  await Promise.all(people.map(({ browser }) => claim(browser, 'NH3-RACE')));
  const { rows } = await app.query("select user_id from user_devices where device_code = 'NH3-RACE'");
  assert.equal(rows.length, 1);
});

test('a silent device or one with a missing sensor is not linked; a late one is, with a warning', async () => {
  const { browser } = await app.signedIn();
  await app.createDevice('NH3-SILENT', { readings: false });
  await app.createDevice('NH3-PARTIAL', { readings: { temp: 28, ph: 7 } });
  await app.createDevice('NH3-LATE', { ageSeconds: 600 });
  assert.equal((await claim(browser, 'NH3-SILENT')).body.linked, false);
  const partial = (await claim(browser, 'NH3-PARTIAL')).body;
  assert.equal(partial.linked, false);
  assert.match(partial.checks[2].message, /ammonia, humidity, chlorine/);
  const late = (await claim(browser, 'NH3-LATE')).body;
  assert.deepEqual([late.linked, late.checks[1].status], [true, 'warning']);
});

test('a sensor that went silent does not count as reporting', async () => {
  const { browser } = await app.signedIn();
  const readings = { temp: 28, ammonia: 0.1, humidity: 60 };
  await app.createDevice('NH3-STUCK', { readings });
  await app.addReading('NH3-STUCK', { ph: 7 }, 2 * 24 * 60 * 60);
  await app.addReading('NH3-STUCK', { chlorine: 0.5 }, 110);
  const stuck = (await claim(browser, 'NH3-STUCK')).body;
  assert.deepEqual([stuck.linked, stuck.checks.map((c) => c.status)], [false, ['pass', 'pass', 'fail']]);
  assert.equal(stuck.checks[2].message, 'No new data from: ph.');

  await app.addReading('NH3-STUCK', { ph: 7.1 });
  const repaired = (await claim(browser, 'NH3-STUCK')).body;
  assert.equal(repaired.linked, true);
  assert.match(repaired.checks[2].message, /^All expected sensors are reporting/);

  // Of a device that is offline, the data from just before it went offline counts
  await app.createDevice('NH3-WASLATE', { readings, ageSeconds: 600 });
  await app.addReading('NH3-WASLATE', { ph: 7 }, 700);
  await app.addReading('NH3-WASLATE', { chlorine: 0.5 }, 730);
  assert.equal((await claim(browser, 'NH3-WASLATE')).body.checks[2].message, 'No new data from: chlorine.');
  await app.query("delete from readings where device_code = 'NH3-WASLATE' and sensor_type = 'humidity'");
  assert.equal((await claim(browser, 'NH3-WASLATE')).body.checks[2].message, 'Missing sensors: humidity. No new data from: chlorine.');
  await app.addReading('NH3-WASLATE', { humidity: 60, chlorine: 0.5 }, 600);
  const late = (await claim(browser, 'NH3-WASLATE')).body;
  assert.deepEqual([late.linked, late.checks.map((c) => c.status)], [true, ['pass', 'warning', 'pass']]);
  assert.match(late.checks[2].message, /^All expected sensors were in its last data/);
});

test('"check" never links, and a code that cannot be right is refused', async () => {
  const { browser } = await app.signedIn();
  await app.createDevice('NH3-CHECK');
  assert.equal((await browser.post('/api/devices/check', { deviceCode: 'NH3-CHECK' })).body.canLink, true);
  assert.deepEqual((await browser.get('/api/devices')).body, []);
  for (const code of ['', 'ab', '-NH3', "NH3'; --", 'x'.repeat(33), 5, null]) {
    assert.equal((await claim(browser, code)).status, 400, String(code));
  }
});

// ---------- Online status ----------
test('a device is online when it sent a reading in the last 2 minutes', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-ON', { owner: user, ageSeconds: 110 });
  await app.createDevice('NH3-OFF', { owner: user, ageSeconds: 130 });
  await app.createDevice('NH3-NEVER', { owner: user, readings: false });
  const list = (await browser.get('/api/devices')).body;
  assert.deepEqual(Object.fromEntries(list.map((d) => [d.deviceCode, d.online])), {
    'NH3-ON': true, 'NH3-OFF': false, 'NH3-NEVER': false,
  });
});

// One sensor can stop while the others go on. Its last value must not look like a current one.
test('a value measured more than 2 minutes ago is marked old, also while the device is online', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-OLDVALUE', { owner: user, readings: false });
  const secondsAgo = (seconds) => new Date(Date.now() - seconds * 1000).toISOString();
  await app.publish('NH3-OLDVALUE', { ph: 7, chlorine: 0.5, timestamp: secondsAgo(2 * 24 * 60 * 60) });
  await app.publish('NH3-OLDVALUE', { chlorine: 0.6, timestamp: secondsAgo(130) });
  await app.publish('NH3-OLDVALUE', { humidity: 60, timestamp: secondsAgo(110) });
  await app.publish('NH3-OLDVALUE', { temp: 21 });
  const { online, latest } = (await browser.get('/api/devices/NH3-OLDVALUE/latest')).body;
  assert.equal(online, true);
  const old = Object.fromEntries(Object.entries(latest).map(([sensor, { stale }]) => [sensor, stale]));
  assert.deepEqual(old, { ph: true, chlorine: true, humidity: false, temp: false });
  assert.equal(latest.ph.value, 7, 'the last value is still there');
});

test('an "offline" message counts until the device sends a newer reading', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-WILL', { owner: user, ageSeconds: 30 });
  const online = async () => (await browser.get('/api/devices/NH3-WILL/latest')).body.online;
  assert.equal(await online(), true);
  await app.publish('NH3-WILL', 'offline', 'status');
  assert.equal(await online(), false);
  await app.publish('NH3-WILL', '{"status":"online"}', 'status');
  assert.equal(await online(), true);
});

// ---------- Readings from devices ----------
test('readings of a registered device are saved; others and broken messages are ignored', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-LIVE', { owner: user, readings: false });
  await app.publish('NH3-LIVE', { temp: 21.5, ph: 7, note: 'text', bad: null, timestamp: new Date().toISOString() });
  await app.publish('NH3-LIVE', 'not json');
  await app.publish('NH3-LIVE', [1, 2]);
  await app.publish('NH3-GHOST', { temp: 20 });
  const { latest } = (await browser.get('/api/devices/NH3-LIVE/latest')).body;
  assert.deepEqual(Object.keys(latest).sort(), ['ph', 'temp']);
  assert.equal(latest.temp.value, 21.5);
  const ghost = await app.query("select 1 from readings where device_code = 'NH3-GHOST'");
  assert.equal(ghost.rowCount, 0);
});

// Sends one reading with this timestamp and returns the time it was saved under
let timeTests = 0;
async function savedTime(timestamp) {
  timeTests += 1;
  const code = await app.createDevice(`NH3-TIME-${timeTests}`, { readings: false });
  await app.publish(code, { temp: 20, timestamp });
  const { rows } = await app.query('select recorded_at from readings where device_code = $1', [code]);
  assert.equal(rows.length, 1, 'the reading itself is always kept');
  return rows[0].recorded_at;
}
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const fromNow = (ms) => new Date(Date.now() + ms).toISOString();

for (const [name, timestamp] of [
  ['missing', () => undefined],
  ['null', () => null],
  ['empty', () => ''],
  ['not a date', () => 'yesterday'],
  ['true', () => true],
  ['a list', () => [2026]],
  ['zero', () => 0],
  ['seconds since the device started', () => 5230],
  ['from a clock that was never set', () => '2000-01-01T00:00:12Z'],
  ['a year ahead', () => fromNow(365 * DAY)],
  ['8 hours ahead (local time sent as UTC)', () => fromNow(8 * 60 * MINUTE)],
  ['too large for a date', () => 1e20],
]) {
  test(`a timestamp that is ${name} is replaced by the time of arrival`, async () => {
    const saved = await savedTime(timestamp());
    assert.ok(Math.abs(saved - Date.now()) < MINUTE, `saved as ${saved.toISOString()}`);
  });
}

test('a timestamp in Unix seconds or milliseconds is understood', async () => {
  const seconds = Math.floor((Date.now() - 10 * MINUTE) / 1000);
  assert.equal((await savedTime(seconds)).getTime(), seconds * 1000);
  assert.equal((await savedTime(seconds * 1000)).getTime(), seconds * 1000);
});

test('a correct timestamp is kept, also of readings a device saved up while it was offline', async () => {
  for (const ms of [0, -5 * MINUTE, -3 * DAY, -29 * DAY]) {
    const timestamp = fromNow(ms);
    assert.equal((await savedTime(timestamp)).toISOString(), timestamp);
  }
});

test('one reading with a date in the future does not stay the "latest" value', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-FUTURE', { owner: user, readings: false });
  await app.publish('NH3-FUTURE', { temp: 99, timestamp: fromNow(365 * DAY) });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await app.publish('NH3-FUTURE', { temp: 21, timestamp: fromNow(0) });
  assert.equal((await browser.get('/api/devices/NH3-FUTURE/latest')).body.latest.temp.value, 21);
});

// ---------- Messages that arrive more than once ----------
const HOUR = 60 * MINUTE;
const csvRows = async (browser, code) => (await browser.get(`/api/devices/${code}/export.csv`)).text.trim().split('\r\n').slice(1);

test('a message that arrives twice is saved once', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-TWICE', { owner: user, readings: false });
  const message = { temp: 20, ph: 7, timestamp: fromNow(-MINUTE) };
  await app.publish('NH3-TWICE', message);
  await Promise.all([app.publish('NH3-TWICE', message), app.publish('NH3-TWICE', message)]);
  await app.publish('NH3-TWICE', { ...message, chlorine: 0.5 }); // only the new part is added
  assert.equal((await csvRows(browser, 'NH3-TWICE')).length, 3);
  const { points } = (await browser.get('/api/devices/NH3-TWICE/series?sensor=temp&range=1h')).body;
  assert.equal(points[0].count, 1);

  // The same values at another time are a new reading
  await app.publish('NH3-TWICE', { ...message, timestamp: fromNow(0) });
  assert.equal((await csvRows(browser, 'NH3-TWICE')).length, 5);
});

test('an old message that the broker kept does not make a silent device online', async () => {
  const { browser, user } = await app.signedIn();
  const latest = async (code) => (await browser.get(`/api/devices/${code}/latest`)).body;
  const old = { temp: 20, timestamp: fromNow(-3 * HOUR) };
  // Saved before
  await app.createDevice('NH3-KEPT', { owner: user, readings: false });
  await app.publish('NH3-KEPT', old);
  await app.age('readings', 'created_at', 'device_code = $1', ['NH3-KEPT'], 3 * 3600);
  assert.equal((await latest('NH3-KEPT')).online, false);
  await app.publish('NH3-KEPT', old, 'readings', { retain: true });
  assert.equal((await latest('NH3-KEPT')).online, false);
  assert.equal((await csvRows(browser, 'NH3-KEPT')).length, 1);

  // Missed, because the backend was off: saved now, but still not a sign of life
  await app.createDevice('NH3-MISSED', { owner: user, readings: false });
  await app.publish('NH3-MISSED', old, 'readings', { retain: true });
  const missed = await latest('NH3-MISSED');
  assert.deepEqual([missed.online, missed.latest.temp.value], [false, 20]);
  assert.ok(Math.abs(new Date(missed.lastSeen) - new Date(old.timestamp)) < MINUTE, 'last seen when it was measured');
});

test('a kept message without a usable time is ignored, because nobody knows when it was measured', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-NOTIME', { owner: user, readings: false });
  await app.publish('NH3-NOTIME', { temp: 20 }, 'readings', { retain: true });
  await app.publish('NH3-NOTIME', { temp: 20, timestamp: 'yesterday' }, 'readings', { retain: true });
  assert.deepEqual(await csvRows(browser, 'NH3-NOTIME'), []);
  await app.publish('NH3-NOTIME', { temp: 20 });
  assert.equal((await csvRows(browser, 'NH3-NOTIME')).length, 1, 'a new message without a time is saved');
});

test('with two values for the same moment, both are kept and every page shows the last one', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-TIE', { owner: user, readings: false });
  const timestamp = fromNow(-1000);
  for (const temp of [20, 25, 22]) await app.publish('NH3-TIE', { temp, timestamp });
  assert.equal((await csvRows(browser, 'NH3-TIE')).length, 3);
  assert.equal((await browser.get('/api/devices/NH3-TIE/latest')).body.latest.temp.value, 22);
  const { rows } = (await browser.get('/api/devices/NH3-TIE/history')).body;
  assert.deepEqual(rows.map((row) => row.values.temp), [22]);
});

// ---------- History, chart and export ----------
test('history groups sensors by time, newest first, with the worst status, a filter and pages', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-HIST', { owner: user, readings: false });
  await browser.put('/api/devices/NH3-HIST/limits/temp', { min: 20, max: 30 });
  const start = Date.now() - 60000;
  for (const temp of [25, 29.5, 31, 32]) { // normal, near the limit, just past it, far past it
    await app.publish('NH3-HIST', { temp, ph: 7, timestamp: new Date(start + temp * 1000).toISOString() });
  }
  const url = '/api/devices/NH3-HIST/history';
  const all = (await browser.get(url)).body;
  assert.equal(all.total, 4, 'temp and ph of one message are one row');
  assert.deepEqual(all.rows.map((r) => [r.values.temp, r.values.ph, r.status]), [
    [32, 7, 'critical'], [31, 7, 'warning'], [29.5, 7, 'warning'], [25, 7, 'normal'],
  ]);
  assert.equal((await browser.get(`${url}?status=warning`)).body.total, 2);
  const page = (await browser.get(`${url}?pageSize=3&page=2`)).body;
  assert.deepEqual([page.rows.length, page.totalPages], [1, 2]);
  for (const bad of ['status=bad', 'from=never', 'from=2026-02-01&to=2026-01-01']) {
    assert.equal((await browser.get(`${url}?${bad}`)).status, 400, bad);
  }
});

test('the status in History is right exactly on a boundary', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-EDGE', { owner: user, readings: false });
  await browser.put('/api/devices/NH3-EDGE/limits/temp', { min: 24, max: 30 });
  // The same values are in frontend/tests/status.test.jsx, for the Dashboard
  const expected = {
    30.6: 'warning', 30.61: 'critical', 23.4: 'warning', 23.39: 'critical',
    29.4: 'warning', 29.39: 'normal', 24.6: 'warning', 24.61: 'normal', 30: 'warning', 24: 'warning', 27: 'normal',
  };
  for (const [i, temp] of Object.keys(expected).entries()) {
    await app.publish('NH3-EDGE', { temp: Number(temp), timestamp: fromNow(-i * 1000) });
  }
  const { rows } = (await browser.get('/api/devices/NH3-EDGE/history?pageSize=50')).body;
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.values.temp, row.status])), expected);
});

test('the CSV export holds the readings and cannot run a formula in a spreadsheet', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-CSV', { owner: user, readings: { temp: 21.5, '=HYPERLINK("x")': 1 } });
  const res = await browser.get('/api/devices/NH3-CSV/export.csv');
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.text, /^device,timestamp,sensor,value,local time \(UTC\)\r\n/);
  assert.match(res.text, /"NH3-CSV",\d{4}-[^,]+,"temp",21\.5,\d{4}-/);
  assert.ok(res.text.includes(`"'=HYPERLINK(""x"")"`));
});

// A device of a new user with one reading at each of these times. Returns (path) => the reply for that device.
async function deviceWithReadingsAt(code, times) {
  const { browser, user } = await app.signedIn();
  await app.createDevice(code, { owner: user, readings: false });
  for (const at of times) {
    await app.query("insert into readings (device_code, sensor_type, value, recorded_at) values ($1, 'temp', 20, $2)", [code, at]);
  }
  return (path) => browser.get(`/api/devices/${code}/${path}`);
}

test('the CSV has the time in UTC and in the time zone of the user', async () => {
  const get = await deviceWithReadingsAt('NH3-CSVZONE', ['2026-03-07T17:30:05.250Z', '2026-07-01T03:00:00Z']);
  const csv = async (query) => (await get(`export.csv${query}`)).text.trim().split('\r\n');
  assert.deepEqual(await csv('?timeZone=Asia/Manila'), [
    'device,timestamp,sensor,value,local time (Asia/Manila)',
    '"NH3-CSVZONE",2026-03-07T17:30:05.250Z,"temp",20,2026-03-08 01:30:05',
    '"NH3-CSVZONE",2026-07-01T03:00:00.000Z,"temp",20,2026-07-01 11:00:00',
  ]);
  const newYork = await csv('?timeZone=America/New_York'); // winter time, then summer time
  assert.match(newYork[1], /,2026-03-07 12:30:05$/);
  assert.match(newYork[2], /,2026-06-30 23:00:00$/);
  for (const unknown of ['', '?timeZone=Mars/Base', '?timeZone=UTC&timeZone=x', '?timeZone=%0D%0A=1']) {
    assert.match((await csv(unknown))[0], /local time \(UTC\)$/);
  }
});

test('daily chart points follow the days of the user, also when the clocks change', async () => {
  // New York: 5 hours behind UTC in winter, 4 in summer. The clocks changed on March 8.
  const get = await deviceWithReadingsAt('NH3-DAYS', [
    '2026-03-01T04:30:00Z', '2026-03-01T05:30:00Z', '2026-03-08T04:59:59Z', '2026-03-08T05:00:00Z', '2026-03-09T03:59:59Z',
    '2026-06-02T03:30:00Z', '2026-06-02T04:30:00Z',
  ]);
  const series = async (zone, from, to) => (await get(`series?sensor=temp&timeZone=${zone}&from=${from}&to=${to}`)).body;
  const times = (list) => list.map((t) => new Date(t).toISOString().slice(0, 16));
  const days = await series('America/New_York', '2026-01-01T05:00:00Z', '2026-07-01T03:59:59.999Z');
  assert.equal(days.bucketSeconds, 86400);
  assert.deepEqual(days.points.map((p) => [times([p.t])[0], p.count]), [
    ['2026-02-28T05:00', 1], ['2026-03-01T05:00', 1], ['2026-03-07T05:00', 1], ['2026-03-08T05:00', 2], ['2026-06-01T04:00', 1], ['2026-06-02T04:00', 1],
  ]);
  // One start for every day, without a hole or a double one
  assert.equal(days.starts.length, 181);
  assert.deepEqual(times([days.starts[0], days.starts[66], days.starts[67], days.starts[180]]), ['2026-01-01T05:00', '2026-03-08T05:00', '2026-03-09T04:00', '2026-06-30T04:00']);

  // Points of 6 hours start at midnight, 6 AM, noon and 6 PM in Manila
  const quarters = await series('Asia/Manila', '2026-02-28T16:00:00Z', '2026-04-15T15:59:59Z');
  assert.equal(quarters.bucketSeconds, 6 * 3600);
  assert.deepEqual(times(quarters.starts.slice(0, 3)), ['2026-02-28T16:00', '2026-02-28T22:00', '2026-03-01T04:00']);
  assert.deepEqual(quarters.points.map((p) => [times([p.t])[0], p.count]), [['2026-03-01T04:00', 2], ['2026-03-08T04:00', 2], ['2026-03-08T22:00', 1]]);

  // Whole hours in India are half hours in UTC. Without a known time zone it is UTC.
  const hours = await series('Asia/Kolkata', '2026-02-28T18:30:00Z', '2026-03-09T18:29:59Z');
  assert.equal(hours.bucketSeconds, 3600);
  assert.deepEqual(times([hours.starts[0], hours.points[0].t]), ['2026-02-28T18:30', '2026-03-01T04:30']);
  assert.deepEqual(times((await series('Mars/Base', '2026-02-28T18:30:00Z', '2026-03-09T18:29:59Z')).starts.slice(0, 2)), ['2026-02-28T18:00', '2026-02-28T19:00']);
});

test('the chart averages readings and refuses ranges that make no sense', async () => {
  const { browser, user } = await app.signedIn();
  await app.createDevice('NH3-CHART', { owner: user, readings: { temp: 20 }, ageSeconds: 7200 });
  await app.addReading('NH3-CHART', { temp: 30 }, 7200);
  const url = '/api/devices/NH3-CHART/series';
  const { points } = (await browser.get(`${url}?sensor=temp&range=24h`)).body;
  assert.equal(points.reduce((n, p) => n + p.count, 0), 2);
  assert.equal(Math.max(...points.map((p) => p.max)), 30);
  for (const bad of ['', 'sensor=a;b', 'sensor=temp&range=9y', 'sensor=temp&from=2020-01-01', 'sensor=temp&from=x']) {
    assert.equal((await browser.get(`${url}?${bad}`)).status, 400, bad);
  }
});
