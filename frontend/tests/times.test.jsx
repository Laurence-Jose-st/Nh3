// @vitest-environment jsdom
// How dates and times are shown: readings 5 seconds or a year apart must not look the same
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { closeApp, openApp } from './helpers/app';
import { withDevice } from './helpers/device';
import { formatDateTime, formatStamp, formatWhen } from '../src/lib/format';
import { formatTooltipTime } from '../src/lib/series';

// Times in the time zone of this computer. It is June 15, 2026.
const at = (year, month, day, ...time) => new Date(year, month - 1, day, ...time).toISOString();
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 15, 12) }));
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

test('History shows the seconds, and the year of readings from another year', async () => {
  const times = [at(2026, 6, 14, 18, 20, 10), at(2026, 6, 14, 18, 20, 5), at(2025, 6, 14, 18, 20, 5)];
  const history = times.map((recordedAt, i) => ({ recordedAt, status: 'unset', values: { temp: 20 + i } }));
  await openApp('/history', {}, withDevice({ latest: { temp: { value: 20, recordedAt: times[0], stale: true } }, history }));
  const expected = ['Jun 14 · 6:20:10 PM', 'Jun 14 · 6:20:05 PM', 'Jun 14, 2025 · 6:20:05 PM'];
  const table = within(await screen.findByRole('table'));
  const firstCells = table.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent.replace(/\u00a0/g, ' '));
  expect(firstCells).toEqual(expected);
  for (const text of expected) expect(screen.getAllByText(text)).toHaveLength(2); // the table and the phone list
});

test.each([
  ['formatStamp', formatStamp, 'Jun 14 · 6:20 PM', 'Jun 14, 2025 · 6:20 PM'],
  ['formatDateTime', formatDateTime, 'Jun 14, 6:20 PM', 'Jun 14, 2025, 6:20 PM'],
  ['formatWhen', formatWhen, 'Yesterday, 6:20 PM', 'Jun 14, 2025, 6:20 PM'],
  ['formatTooltipTime', formatTooltipTime, 'Jun 14, 6:20 PM', 'Jun 14, 2025, 6:20 PM'],
])('%s adds the year only when it is not the current year', (name, format, thisYear, lastYear) => {
  expect(format(at(2026, 6, 14, 18, 20))).toBe(thisYear);
  expect(format(at(2025, 6, 14, 18, 20))).toBe(lastYear);
});

test('"Yesterday" also works across New Year', () => {
  vi.setSystemTime(new Date(2027, 0, 1, 8));
  expect(formatWhen(at(2026, 12, 31, 18, 20))).toBe('Yesterday, 6:20 PM');
  expect(formatWhen(at(2026, 12, 30, 18, 20))).toBe('Dec 30, 2026, 6:20 PM');
});
