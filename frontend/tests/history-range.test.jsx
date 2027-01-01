// @vitest-environment jsdom
// The days that the History chart asks for and says it shows
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { click, closeApp, openApp, type } from './helpers/app';
import { CODE, withDevice } from './helpers/device';

// It is June 15, 2026, in the time zone of this computer
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 15, 12) }));
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

const start = (month, day) => new Date(2026, month - 1, day).toISOString();
const end = (month, day) => new Date(2026, month - 1, day, 23, 59, 59, 999).toISOString();

test.each([
  ['only an end, long ago', '', '2026-06-01', start(5, 26), end(6, 1), 'May 26 – Jun 1, 2026 (7 days, because From is empty)'],
  ['only an end, a few days ago', '', '2026-06-13', start(6, 7), end(6, 13), 'Jun 7 – Jun 13, 2026 (7 days, because From is empty)'],
  ['only an end, in the future', '', '2026-07-30', start(6, 9), end(6, 15), 'Jun 9 – Jun 15, 2026 (7 days, because From is empty)'],
  ['no dates', '', '', start(6, 9), end(6, 15), 'Jun 9 – Jun 15, 2026 (7 days, because From is empty)'],
  ['both dates', '2026-05-01', '2026-05-20', start(5, 1), end(5, 20), 'May 1 – May 20, 2026'],
  ['only a start', '2026-05-01', '', start(5, 1), undefined, 'Since May 1, 2026'],
])('%s', async (name, from, to, askedFrom, askedTo, text) => {
  const recordedAt = start(5, 20);
  const latest = { temp: { value: 20, recordedAt, stale: true } };
  const app = await openApp('/history', {}, withDevice({ latest, history: [{ recordedAt, status: 'unset', values: { temp: 20 } }] }));
  const asked = (page) => app.calls.filter((call) => call.key === `GET /api/devices/${CODE}/${page}`).at(-1).query;
  await screen.findByText('Jun 9 – Jun 15, 2026');

  type('From', from);
  type('To', to);
  click('button', 'Apply range');
  await screen.findByText(text);
  await waitFor(() => expect([asked('series').from, asked('series').to]).toEqual([askedFrom, askedTo]));
  // The table still lists everything up to the end date
  expect([asked('history').from, asked('history').to]).toEqual([from ? askedFrom : undefined, to ? end(...to.split('-').slice(1).map(Number)) : undefined]);
});
