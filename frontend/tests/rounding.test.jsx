// @vitest-environment jsdom
// Rounding must never hide that a reading is past its limit
import { afterEach, expect, test } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { closeApp, openApp } from './helpers/app';
import { withDevice } from './helpers/device';
import SeriesChart from '../src/components/SeriesChart';
import { describeTarget } from '../src/lib/limits';
import { formatValue } from '../src/lib/sensors';

afterEach(closeApp);

const now = new Date().toISOString();
const LIMITS = { temp: { min: 20, max: 30 }, humidity: { min: 40, max: 60.4 } };
const VALUES = { temp: 30.04, humidity: 60.46 };
const latest = Object.fromEntries(Object.entries(VALUES).map(([key, value]) => [key, { value, recordedAt: now, stale: false }]));
const alert = (sensor, peakValue, limit) => ({
  id: sensor, sensor, direction: 'high', limit, triggerValue: peakValue, peakValue, severity: 'warning', openedAt: now, resolvedAt: null, resolvedValue: null,
});
const alerts = [alert('temp', 30.04, 30), alert('humidity', 60.46, 60.4)];
const backend = withDevice({ latest, limits: LIMITS, alerts, history: [{ recordedAt: now, status: 'warning', values: VALUES }] });

test('the Dashboard cards and alerts show that the reading is past the limit', async () => {
  await openApp('/dashboard', {}, backend);
  const card = async (name) => within((await screen.findByRole('heading', { level: 3, name })).closest('li'));
  const temp = await card('Temperature');
  temp.getByText('30.04');
  temp.getByText(/20\.0–30\.0 °C/);
  const humidity = await card('Humidity');
  humidity.getByText('60.5');
  humidity.getByText(/40–60\.4 %/);
  await screen.findByText(/· 30\.04 °C/);
  screen.getByText(/· 60\.5 %/);
});

test('so does the Alerts page', async () => {
  await openApp('/alerts', {}, backend);
  await screen.findByText('30.04 °C, limit 30.0');
  screen.getByText('60.5 %, limit 60.4');
});

test('so does the History page, in the table and in the phone list', async () => {
  await openApp('/history', {}, backend);
  expect(await screen.findAllByText('30.04 °C')).toHaveLength(2);
  screen.getByText('60.5 %');
  screen.getByText('60.5 % humidity');
});

test('the text under the chart shows the limit as it was set', () => {
  const series = { from: now, to: now, bucketSeconds: 900, starts: [], points: [] };
  render(<SeriesChart series={series} sensor="humidity" tickKey="24h" limit={LIMITS.humidity} label="Humidity" />);
  screen.getByText('Upper limit: 60.4 %');
});

test.each([
  ['temp', 30.04, { min: 20, max: 30 }, '30.04'], // just above
  ['temp', 19.96, { min: 20, max: 30 }, '19.96'], // just below
  ['temp', 30, { min: 20, max: 30 }, '30.0'], // on the limit is not past it
  ['temp', 30.06, { min: 20, max: 30 }, '30.1'], // the usual decimals are enough
  ['temp', 25.04, { min: 20, max: 30 }, '25.0'],
  ['temp', 30.0004, { min: null, max: 30 }, '30.0004'],
  ['humidity', 60.3, { min: null, max: 60.4 }, '60'],
  ['ph', 8.496, { min: null, max: 8.498 }, '8.496'], // within: must not look past it
  ['temp', -0.04, { min: 0, max: 30 }, '-0.04'],
  ['temp', -0.04, undefined, '0.0'], // not "-0.0"
  ['temp', -1.26, undefined, '-1.3'],
])('%s %d with limits %o is shown as %s', (sensor, value, limit, text) => {
  expect(formatValue(sensor, value, limit)).toBe(text);
});

test.each([
  ['humidity', { min: 40, max: 60.4 }, '40–60.4 %'],
  ['ammonia', { min: null, max: 0.505 }, 'Max 0.505 mg/L'],
  ['temp', { min: -0.25, max: null }, 'Min -0.25 °C'],
])('limits of %s are shown as they were set', (sensor, limit, text) => {
  expect(describeTarget(sensor, limit)).toBe(text);
});
