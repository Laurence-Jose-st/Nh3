// @vitest-environment jsdom
// Every time on the website, and the days picked on the History page, follow the time zone of the profile
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { click, closeApp, openApp } from './helpers/app';
import { CODE, withDevice } from './helpers/device';
import { browserTimeZone, setTimeZone } from '../src/lib/timeZones';
import { chartRange, defaultRange, endOfDayISO, startOfDayISO } from '../src/lib/dates';
import { formatReadingTime, formatStamp, formatWhen } from '../src/lib/format';
import { formatTick, formatTooltipTime } from '../src/lib/series';

// 10:30 AM on June 15 in UTC is 12:30 AM on June 16 on Kiritimati, where no computer that runs these tests is
const ZONE = 'Pacific/Kiritimati';
const NOW = '2026-06-15T10:30:00.000Z';
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }));
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

const latest = { temp: { value: 20, recordedAt: '2026-06-15T09:30:00Z', stale: true } };
const alert = {
  id: 'a', sensor: 'temp', direction: 'high', limit: 30, triggerValue: 31, peakValue: 31, severity: 'warning', openedAt: '2026-06-15T09:45:00Z', resolvedAt: null, resolvedValue: null,
};
const history = [{ recordedAt: '2026-06-15T10:20:05Z', status: 'unset', values: { temp: 20 } }];
const backend = withDevice({ latest, lastSeen: NOW, alerts: [alert], history });
const CSV = `GET /api/devices/${CODE}/export.csv`;
const open = (path, timeZone = ZONE) => openApp(path, { timeZone }, { ...backend, [CSV]: () => [200, {}] });
const asked = (app, page) => app.calls.filter((call) => call.key === `GET /api/devices/${CODE}/${page}`).at(-1).query;

test('Dashboard, Alerts and Devices show times in the time zone of the profile', async () => {
  const dashboard = await open('/dashboard');
  await screen.findByText(/Last value: Yesterday, 11:30 PM/);
  await screen.findByText(/^Yesterday, 11:45 PM/);
  await waitFor(() => expect(asked(dashboard, 'series').timeZone).toBe(ZONE));
  closeApp();
  await open('/alerts');
  await screen.findByText('Jun 15, 11:45 PM');
  closeApp();
  await open('/devices');
  await screen.findByText('Jun 16 · 12:30 AM');
});

test('History uses it for the rows, the picked days, the chart and the CSV', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  const app = await open('/history');
  const row = within(await screen.findByRole('table')).getAllByRole('cell')[0];
  expect(row.textContent.replace(/\u00a0/g, ' ')).toBe('Jun 16 · 12:20:05 AM');
  screen.getByText(/Times are in the Pacific\/Kiritimati time zone/);

  // The last 7 days, as days on Kiritimati (14 hours ahead of UTC)
  expect([screen.getByLabelText('From').value, screen.getByLabelText('To').value]).toEqual(['2026-06-10', '2026-06-16']);
  const range = { from: '2026-06-09T10:00:00.000Z', to: '2026-06-16T09:59:59.999Z' };
  expect(asked(app, 'history')).toMatchObject(range);
  expect(asked(app, 'series')).toMatchObject({ ...range, timeZone: ZONE });
  await screen.findByText('Jun 10 – Jun 16, 2026');
  click('button', 'Export CSV');
  await waitFor(() => expect(asked(app, 'export.csv')).toMatchObject({ ...range, timeZone: ZONE }));
});

test('without a time zone in the profile, or with one this browser does not know, it is the one of the browser', async () => {
  for (const timeZone of [null, 'Mars/Base']) {
    const app = await open('/history', timeZone);
    const midnight = new Date(2026, 5, new Date(NOW).getDate() - 6).toISOString();
    await waitFor(() => expect(asked(app, 'series')).toMatchObject({ from: midnight, timeZone: browserTimeZone() }));
    closeApp();
  }
});

test.each([
  ['Asia/Manila', '2026-06-15', '2026-06-14T16:00:00.000Z', '2026-06-15T15:59:59.999Z'],
  ['Asia/Kolkata', '2026-06-15', '2026-06-14T18:30:00.000Z', '2026-06-15T18:29:59.999Z'],
  ['America/New_York', '2026-03-08', '2026-03-08T05:00:00.000Z', '2026-03-09T03:59:59.999Z'], // 23 hours
  ['America/New_York', '2026-11-01', '2026-11-01T04:00:00.000Z', '2026-11-02T04:59:59.999Z'], // 25 hours
  ['America/Havana', '2025-11-02', '2025-11-02T04:00:00.000Z', '2025-11-03T04:59:59.999Z'], // midnight comes twice
  ['America/Santiago', '2025-09-07', '2025-09-07T04:00:00.000Z', '2025-09-08T02:59:59.999Z'], // starts at 1 AM
])('a day in %s (%s) starts and ends at the right moment', (zone, day, start, end) => {
  setTimeZone(zone);
  expect([startOfDayISO(day), endOfDayISO(day)]).toEqual([start, end]);
});

test('dates, years and "Yesterday" follow the time zone too', () => {
  setTimeZone(ZONE);
  const now = new Date('2026-12-31T12:00:00Z'); // 2 AM on January 1, 2027
  vi.setSystemTime(now);
  expect(defaultRange()).toEqual({ from: '2026-12-26', to: '2027-01-01' });
  expect(chartRange('', '2026-03-03')).toEqual({ from: '2026-02-25', to: '2026-03-03' });
  expect(formatWhen('2026-12-31T09:00:00Z')).toBe('Yesterday, 11:00 PM');
  expect(formatStamp('2026-12-31T09:00:00Z')).toBe('Dec 31, 2026 · 11:00 PM');
  expect(formatReadingTime('2026-12-31T10:00:00Z').replace(/\u00a0/g, ' ')).toBe('Jan 1 · 12:00:00 AM');
  expect(formatTick(Date.parse('2026-12-31T10:00:00Z'), '7d')).toBe('Jan 1');
  expect(formatTick(Date.parse('2026-12-31T10:00:00Z'), '24h')).toBe('12:00 AM');
  expect(formatTooltipTime(Date.parse('2026-12-31T10:00:00Z'))).toBe('Jan 1, 12:00 AM');
});
