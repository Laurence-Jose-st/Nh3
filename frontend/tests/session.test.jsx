// @vitest-environment jsdom
// Renewing the session: the access token lasts 15 minutes, then the refresh cookie gets a new one
import { afterEach, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { OFFLINE, PASSWORD, USER, click, closeApp, openApp, type } from './helpers/app';
import { api, onSessionExpired, setAccessToken } from '../src/lib/api';

afterEach(closeApp);

const REFRESH = 'POST /api/auth/refresh';
const DEVICES = 'GET /api/devices';
const EXPIRED = [401, { error: 'Invalid or expired token' }];

// Runs work() as a page whose access token has expired. refresh = the reply to the request for a new one.
async function withExpiredToken(refresh, work) {
  const calls = [];
  vi.stubGlobal('fetch', async (url, { headers, credentials }) => {
    const path = new URL(url).pathname;
    calls.push(path);
    expect(credentials).toBe('include'); // or the refresh cookie would not be sent
    await new Promise((resolve) => setTimeout(resolve, 5));
    const [status, data] =
      path === '/api/auth/refresh' ? refresh() : headers.Authorization === 'Bearer new' ? [200, { path }] : EXPIRED;
    return Response.json(data, { status });
  });
  setAccessToken('old');
  const expired = vi.fn();
  const stop = onSessionExpired(expired);
  try {
    const results = await work();
    return { results, expired, calls, refreshes: calls.filter((path) => path === '/api/auth/refresh').length };
  } finally {
    stop();
  }
}
const NEW_TOKEN = () => [200, { accessToken: 'new' }];

test('opening the site again brings the session back, without the sign-in page', async () => {
  const app = await openApp('/devices', {});
  await screen.findByRole('heading', { name: 'Devices' });
  expect(app.visited).toEqual(['/devices']);
  expect(app.sent(REFRESH)).toHaveLength(1);
});

test('an expired token is renewed once and the request is repeated', async () => {
  const { results, calls, expired } = await withExpiredToken(NEW_TOKEN, () => api('/api/devices'));
  expect(results).toEqual({ path: '/api/devices' });
  expect(calls).toEqual(['/api/devices', '/api/auth/refresh', '/api/devices']);
  expect(expired).not.toHaveBeenCalled();
});

test('several requests at the same moment share one renewal', async () => {
  const paths = ['/api/a', '/api/b', '/api/c'];
  const { results, refreshes } = await withExpiredToken(NEW_TOKEN, () => Promise.all(paths.map((path) => api(path))));
  expect(results).toEqual(paths.map((path) => ({ path })));
  expect(refreshes).toBe(1);
});

test('a session that has ended is reported, and the request is not repeated', async () => {
  const { results, calls, expired } = await withExpiredToken(() => EXPIRED, () => api('/api/devices').catch((err) => err));
  expect([results.status, results.message]).toEqual([401, 'Your session expired. Please log in again.']);
  expect(calls).toEqual(['/api/devices', '/api/auth/refresh']);
  expect(expired).toHaveBeenCalledTimes(1);
});

test('losing the connection while renewing does not sign anyone out', async () => {
  const { results, expired } = await withExpiredToken(OFFLINE, () => api('/api/devices').catch((err) => err));
  expect(results.status).toBe(0);
  expect(expired).not.toHaveBeenCalled();
});

// Known bug (finding 13). "fails" = this test is expected to fail; remove the word when the bug is fixed.
test.fails.each([500, 502, 503, 429])('a renewal answered with %s does not sign anyone out', async (status) => {
  const { expired } = await withExpiredToken(() => [status, null], () => api('/api/devices').catch((err) => err));
  expect(expired).not.toHaveBeenCalled();
});

// Known bug (finding 14)
test.fails('a wrong current password is sent to the backend once', async () => {
  const change = 'POST /api/auth/change-password';
  const app = await openApp('/change-password', {}, { [change]: () => [401, { error: 'Current password is incorrect' }] });
  type('Current password', 'Wrong1234');
  type('New password', 'Newpass123');
  type('Confirm new password', 'Newpass123');
  click('button', 'Update password');
  await screen.findByText('Current password is incorrect.');
  expect(app.sent(change)).toHaveLength(1);
});

test('when the session ends while a page is open, signing in again leads back to that page', async () => {
  let ended = false;
  const app = await openApp('/profile', {}, {
    [REFRESH]: () => (ended ? EXPIRED : [200, { accessToken: 'test', user: USER }]),
    [DEVICES]: () => (ended ? EXPIRED : [200, []]),
  });
  ended = true;
  click('link', 'Devices');
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(app.path()).toBe('/login');

  ended = false;
  type('Email', USER.email);
  type('Password', PASSWORD);
  click('button', 'Sign in');
  await screen.findByRole('heading', { name: 'Devices' });
  expect(app.path()).toBe('/devices');
});
