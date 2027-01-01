// @vitest-environment jsdom
// Normal, Warning or Critical must be the same on every page, also exactly on the boundary between them
import { afterEach, expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';
import { closeApp, openApp } from './helpers/app';
import { withDevice } from './helpers/device';
import { sensorStatus } from '../src/lib/limits';

afterEach(closeApp);

// The same values are in backend/tests/devices.test.js, for the History page
test.each([
  [30.6, 'warning'], [30.61, 'critical'], [23.4, 'warning'], [23.39, 'critical'], // past a limit by exactly 10%, or more
  [29.4, 'warning'], [29.39, 'normal'], [24.6, 'warning'], [24.61, 'normal'], // near a limit
  [30, 'warning'], [24, 'warning'], [27, 'normal'],
])('with limits of 24 and 30, %d is %s', (value, status) => {
  expect(sensorStatus(value, { min: 24, max: 30 })).toBe(status);
});

// The rule in whole numbers, which computers calculate exactly. Everything is in thousandths.
function exactStatus(value, min, max) {
  const span = min !== null && max !== null ? max - min : Math.abs(max ?? min) || 1000;
  const past = Math.max(max !== null ? value - max : -Infinity, min !== null ? min - value : -Infinity);
  if (past > 0) return past * 10 > span ? 'critical' : 'warning';
  return past * 10 >= -span ? 'warning' : 'normal';
}

test.each([
  [24, 30], [6.5, 8.5], [6.8, 7.8], [20.1, 28.4], [40, 60.4], [0.02, 0.5], [null, 0.5], [null, 8.3], [6.7, null], [-5, 5], [-3.3, null], [null, 0],
])('limits of %s and %s give the exact status for every value around them', (min, max) => {
  const thousandths = (n) => (n === null ? null : Math.round(n * 1000));
  const wrong = [];
  for (let value = -10000; value <= 80000; value += 5) {
    const status = sensorStatus(value / 1000, { min, max });
    if (status !== exactStatus(value, thousandths(min), thousandths(max))) wrong.push([value / 1000, status]);
  }
  expect(wrong).toEqual([]);
});

test('the Dashboard shows the severity of an alert that the backend worked out, like the Alerts page', async () => {
  const now = new Date().toISOString();
  const alert = { id: '1', sensor: 'temp', direction: 'high', limit: 30, triggerValue: 30.6, peakValue: 30.6, openedAt: now, resolvedAt: null, resolvedValue: null };
  for (const [severity, label] of [['warning', 'Warning'], ['critical', 'Critical']]) {
    const latest = { temp: { value: 27, recordedAt: now, stale: false } };
    const backend = withDevice({ latest, limits: { temp: { min: 24, max: 30 } }, alerts: [{ ...alert, severity }] });
    for (const path of ['/dashboard', '/alerts']) {
      await openApp(path, {}, backend);
      const item = (await screen.findByText(/30\.6 °C/)).closest('li');
      within(item).getByText(label);
      closeApp();
    }
  }
});
