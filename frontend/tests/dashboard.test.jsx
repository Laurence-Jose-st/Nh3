// @vitest-environment jsdom
// The sensor cards on the Dashboard
import { afterEach, expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';
import { closeApp, openApp } from './helpers/app';
import { withDevice } from './helpers/device';

afterEach(closeApp);

const card = async (name) => within((await screen.findByRole('heading', { level: 3, name })).closest('li'));
const now = new Date();
const LIMITS = { temp: { min: 10, max: 30 }, ph: { min: 6, max: 8 } };
// 6:20 PM two days ago, in the time zone of this computer
const longAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 18, 20);
const LATEST = {
  temp: { value: 21.4, recordedAt: now.toISOString(), stale: false },
  ph: { value: 7.1, recordedAt: longAgo.toISOString(), stale: true },
};

test('a sensor that went silent says so, with the time of its last value', async () => {
  await openApp('/dashboard', {}, withDevice({ latest: LATEST, limits: LIMITS }));
  const ph = await card('pH');
  ph.getByText('No new data');
  ph.getByText('7.10');
  ph.getByText(/^Last value: .*6:20 PM$/);
  expect(ph.queryByText('Normal')).toBeNull();

  const temp = await card('Temperature');
  temp.getByText('Normal');
  expect(temp.queryByText(/Last value/)).toBeNull();
  screen.getByText('Online');
});

test('when the whole device is offline every card says Offline, and old values keep their time', async () => {
  const lastSeen = longAgo.toISOString();
  const latest = { ...LATEST, temp: { ...LATEST.temp, recordedAt: lastSeen, stale: true } };
  await openApp('/dashboard', {}, withDevice({ online: false, lastSeen, latest, limits: LIMITS }));
  for (const name of ['pH', 'Temperature']) {
    const sensor = await card(name);
    sensor.getByText('Offline');
    sensor.getByText(/^Last value: .*6:20 PM$/);
    expect(sensor.queryByText('No new data')).toBeNull();
  }
});
