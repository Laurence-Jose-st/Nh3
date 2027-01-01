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

// The server may be restarting or busy. Only its answer 401 means that the session has ended.
test.each([500, 502, 503, 429])('a renewal answered with %s does not sign anyone out', async (status) => {
  let busy = true;
  const { results, expired } = await withExpiredToken(
    () => (busy ? [status, null] : NEW_TOKEN()),
    async () => {
      const first = await api('/api/devices').catch((err) => err);
      busy = false;
      return [first, await api('/api/devices')];
    }
  );
  expect(results[0].status).toBe(status);
  expect(results[0].message).not.toMatch(/expired/i);
  expect(results[1]).toEqual({ path: '/api/devices' }); // works again as soon as the server does
  expect(expired).not.toHaveBeenCalled();
});

const CHANGE = 'POST /api/auth/change-password';
const WRONG = [401, { error: 'Current password is incorrect', code: 'wrong_password' }];
const changePassword = () => {
  type('Current password', PASSWORD);
  type('New password', 'Newpass123');
  type('Confirm new password', 'Newpass123');
  click('button', 'Update password');
};

test('a wrong current password is sent to the backend once, and does not renew the session', async () => {
  const app = await openApp('/change-password', {}, { [CHANGE]: () => WRONG });
  changePassword();
  await screen.findByText('Current password is incorrect.');
  expect(app.sent(CHANGE)).toHaveLength(1);
  expect(app.sent(REFRESH)).toHaveLength(1); // only the one from opening the page
});

test('a session that expired while the password form was open is renewed, and the password is changed', async () => {
  let renewals = 0;
  const app = await openApp('/change-password', {}, {
    [REFRESH]: () => [200, { accessToken: `token-${(renewals += 1)}`, user: USER }],
    [CHANGE]: (body, signedIn, token) => (token === 'token-1' ? EXPIRED : [200, { accessToken: 'token-3', user: USER }]),
  });
  changePassword();
  await screen.findByText('Password updated successfully.');
  expect(app.sent(CHANGE)).toHaveLength(2);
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
