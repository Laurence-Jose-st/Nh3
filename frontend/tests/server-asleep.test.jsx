// @vitest-environment jsdom
// Opening the site while the server is asleep (Render's free plan) or cannot be reached
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import { OFFLINE, USER, VERIFY_TOKEN, click, closeApp, openApp } from './helpers/app';

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

const AWAKE = 'GET /api/auth/me'; // the harmless question
const REFRESH = 'POST /api/auth/refresh';
const SIGNED_IN = [200, { accessToken: 'test', user: USER }];
const SIGNED_OUT = [401, { error: 'Not logged in' }];
const PROXY_PAGE = (status) => () => new Response('<html>Loading</html>', { status });
const NO_ANSWER = () => new Promise(() => {});

const seconds = (n) => act(() => vi.advanceTimersByTimeAsync(n * 1000));
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const WAKING = 'Waking up the server';
const GAVE_UP = 'Can’t reach the server';

// Opens path while the server does not answer. Call wake() to let it answer.
async function openAsleep(path, { asleep = PROXY_PAGE(503), session = SIGNED_IN, strict } = {}) {
  let awake = false;
  const app = await openApp(path, {}, {
    [AWAKE]: () => (awake ? SIGNED_OUT : asleep()),
    [REFRESH]: () => (awake ? session : asleep()),
  }, { strict });
  return { ...app, wake: () => (awake = true) };
}

test.each([
  ['cannot be reached', OFFLINE],
  ['does not answer at all', NO_ANSWER],
  ['is answered for with 502', PROXY_PAGE(502)],
  ['is answered for with 503', PROXY_PAGE(503)],
  ['is answered for with 504', PROXY_PAGE(504)],
  ['is answered for with a loading page', PROXY_PAGE(200)],
])('a server that %s and then wakes up: the person lands on the page they opened', async (what, asleep) => {
  const app = await openAsleep('/devices', { asleep });
  await seconds(5);
  expect(title()).toBe(WAKING);
  expect(screen.getByText(/up to a minute/)).toBeTruthy();
  await seconds(40);
  expect(title()).toBe(WAKING);
  // Each refresh replaces the sign-in token, so it must not be sent before the server can answer
  expect(app.sent(REFRESH)).toHaveLength(0);

  app.wake();
  await seconds(20);
  expect(title()).toBe('Devices');
  expect(app.visited).toEqual(['/devices']);
  expect(app.sent(REFRESH)).toHaveLength(1);
});

test('somebody who is not signed in goes to Sign in once the server is awake', async () => {
  const app = await openAsleep('/devices', { session: SIGNED_OUT });
  await seconds(10);
  expect(app.visited).toEqual(['/devices']);
  app.wake();
  await seconds(20);
  expect(title()).toBe('Sign in');
  expect(app.path()).toBe('/login');
});

test('a real 401 leads to Sign in at once, without the waiting screen', async () => {
  const app = await openApp('/devices', null);
  expect(title()).toBe('Sign in');
  expect(app.sent(REFRESH)).toHaveLength(1);
  await seconds(120);
  expect(title()).toBe('Sign in');
  expect(app.sent(REFRESH)).toHaveLength(1);
});

test('after 90 seconds it stops asking and offers Try again, which works', async () => {
  const app = await openAsleep('/devices', { strict: true });
  await seconds(88);
  expect(title()).toBe(WAKING);
  await seconds(4);
  expect(title()).toBe(GAVE_UP);
  expect(app.visited).toEqual(['/devices']);
  const asked = app.calls.length;
  expect(asked).toBeLessThan(40);
  await seconds(60);
  expect(app.calls).toHaveLength(asked);

  click('button', 'Try again');
  await seconds(1);
  expect(title()).toBe(WAKING);
  await seconds(95);
  expect(title()).toBe(GAVE_UP);

  app.wake();
  click('button', 'Try again');
  await seconds(1);
  expect(title()).toBe('Devices');
});

test('a server that fails during the check itself does not sign anyone out', async () => {
  let tries = 0;
  const app = await openApp('/devices', {}, { [REFRESH]: () => ((tries += 1) === 1 ? [500, { error: 'Oops' }] : SIGNED_IN) });
  await seconds(10);
  expect(title()).toBe('Devices');
  expect(app.visited).toEqual(['/devices']);
});

test('an answer that comes after giving up still opens the page, and is not asked for twice', async () => {
  let answer;
  const app = await openApp('/devices', {}, { [REFRESH]: () => new Promise((resolve) => (answer = resolve)) });
  await seconds(92);
  expect(title()).toBe(GAVE_UP);
  click('button', 'Try again');
  await seconds(1);
  await act(async () => answer(SIGNED_IN));
  await seconds(1);
  expect(title()).toBe('Devices');
  expect(app.sent(REFRESH)).toHaveLength(1);
});

test('a quick answer shows no waiting screen', async () => {
  await openAsleep('/devices');
  await seconds(2);
  expect(screen.queryByText(WAKING)).toBeNull();
});

const LANDING = /ammonia level/;

test('the landing page opens at once, and stays open when the server never answers', async () => {
  const app = await openAsleep('/', { asleep: NO_ANSWER });
  expect(title()).toMatch(LANDING);
  await seconds(100);
  expect(title()).toMatch(LANDING);
  expect(app.visited).toEqual(['/']);
});

test('a signed-in person on the landing page goes on to the Dashboard once the server answers', async () => {
  const app = await openAsleep('/');
  await seconds(10);
  expect(title()).toMatch(LANDING);
  app.wake();
  await seconds(20);
  expect(title()).toBe('Dashboard');
  expect(app.visited).toEqual(['/', '/dashboard']);
});

test('a visitor stays on the landing page, and Sign in waits for the server', async () => {
  const app = await openAsleep('/', { session: SIGNED_OUT });
  await seconds(5);
  click('link', 'Sign in');
  await seconds(1);
  expect(title()).toBe(WAKING);
  app.wake();
  await seconds(20);
  expect(title()).toBe('Sign in');
});

test('a link from a verification email waits for the server too', async () => {
  const app = await openAsleep(`/verify-email?token=${VERIFY_TOKEN}`);
  await seconds(10);
  expect(screen.getByText(/waking up the server/i)).toBeTruthy();
  expect(app.sent('POST /api/auth/verify-email')).toHaveLength(0);
  app.wake();
  await seconds(20);
  expect(screen.getByText('Email verified')).toBeTruthy();
});
