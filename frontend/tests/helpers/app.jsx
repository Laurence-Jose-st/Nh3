// Opens the real website (router, page guards, sign-in state, pages) with a pretend backend.
// Nothing leaves this computer: fetch() is replaced, and an address that is not listed below fails the test.
import { act, cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { Fragment, StrictMode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../../src/App';
import AuthProvider from '../../src/auth/AuthProvider';
import { setAccessToken } from '../../src/lib/api';
import { setTimeZone } from '../../src/lib/timeZones';

// How long a test waits for something to appear (the default of 1 second is short for a busy computer)
configure({ asyncUtilTimeout: 3000 });

export const USER = {
  id: '1', email: 'person@example.com', emailVerified: true, role: 'user', mustChangePassword: false, displayName: null,
  timeZone: null, avatar: 'a1', profileDone: true, onboardingHidden: true, createdAt: '2026-12-01T00:00:00Z',
};

// What the backend answers when the temporary password is chosen again
const SAME_PASSWORD = [422, { error: 'Choose a password that is different from the temporary one.' }];

// The one verification link that works, and the password of its account
export const VERIFY_TOKEN = 'a'.repeat(64);
export const PASSWORD = 'Passw0rd1';

// A reply that stands for a server that cannot be reached
export const OFFLINE = () => {
  throw new TypeError('Failed to fetch');
};

// Fills in one field, found by its label
export const type = (label, value) =>
  fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { value } });
export const click = (role, name) => fireEvent.click(screen.getByRole(role, { name }));

// Opens path as the given user (only the fields that differ from USER), or as a visitor with null.
// changes = replies that differ from the ones below; each gets (body, signedIn, access token).
// Returns { visited, path(), calls, sent(key) }: the addresses the app went through, the current one, and the API
// calls (all of them, or the bodies sent to one address).
// strict = as in development (main.jsx), where React starts every effect twice.
export async function openApp(path, fields, changes = {}, { strict = false } = {}) {
  const Mode = strict ? StrictMode : Fragment;
  let user = fields && { ...USER, ...fields };
  const calls = [];
  const replies = {
    'POST /api/auth/refresh': () => (user ? [200, { accessToken: 'test', user }] : [401, { error: 'Not logged in' }]),
    'POST /api/auth/login': ({ email, password }) => {
      if (email !== USER.email || password !== PASSWORD) return [401, { error: 'Invalid email or password' }];
      user = USER;
      return [200, { accessToken: 'test', user }];
    },
    'POST /api/auth/logout': () => {
      user = null;
      return [200, { ok: true }];
    },
    'POST /api/auth/signup': ({ email }) => [201, { ok: true, email }],
    'POST /api/auth/forgot-password': () => [200, { ok: true }],
    'POST /api/auth/password-link': () => [200, { ok: true }],
    'POST /api/auth/onboarding': ({ hidden }) => {
      user = { ...user, onboardingHidden: hidden };
      return [200, { user }];
    },
    'POST /api/auth/reset-password': () => SAME_PASSWORD,
    'POST /api/auth/change-password': ({ currentPassword, newPassword }) => {
      if (newPassword === currentPassword) return SAME_PASSWORD;
      user = { ...user, mustChangePassword: false };
      return [200, { accessToken: 'test', user }];
    },
    'POST /api/auth/profile': () => {
      user = { ...user, profileDone: true };
      return [200, { user }];
    },
    'POST /api/auth/verify-email': ({ token, password }, signedIn) => {
      if (token !== VERIFY_TOKEN) return [400, { error: 'This link has expired.' }];
      if (!signedIn && !password) return [403, { error: 'Enter your password.', code: 'password_required' }];
      if (!signedIn && password !== PASSWORD) return [403, { error: 'Wrong password.', code: 'wrong_password' }];
      user = user && { ...user, emailVerified: true };
      return [200, { ok: true }];
    },
    'GET /api/auth/me': () => [200, { user }],
    'POST /api/auth/resend-verification': () => [200, { ok: true, retryAfterSeconds: 60 }],
    'GET /api/devices': () => [200, []],
    'GET /api/admin/devices': () => [200, []],
    ...changes,
  };
  vi.stubGlobal('fetch', async (url, { method = 'GET', body, headers = {}, signal } = {}) => {
    const { pathname, searchParams } = new URL(url);
    const key = `${method} ${pathname}`;
    calls.push({ key, body: body && JSON.parse(body), query: Object.fromEntries(searchParams) });
    if (!replies[key]) throw new Error(`The pretend backend has no reply for ${key}`);
    const reply = replies[key](
      calls.at(-1).body,
      Boolean(headers.Authorization),
      (headers.Authorization || '').replace('Bearer ', '')
    );
    const stopped = new Promise((resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
    const result = await Promise.race([reply, stopped]);
    if (result instanceof Response) return result; // for a reply that is not JSON
    const [status, data] = result;
    return Response.json(data, { status });
  });

  const visited = [];
  function Recorder() {
    const { pathname } = useLocation();
    if (visited.at(-1) !== pathname) visited.push(pathname);
    // Stops an endless redirect, which would otherwise freeze the test
    if (visited.length > 20) throw new Error(`Endless redirect: ${visited.slice(0, 6).join(' > ')} ...`);
    return null;
  }
  await act(async () => {
    render(
      <Mode>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider>
            <Recorder />
            <App />
          </AuthProvider>
        </MemoryRouter>
      </Mode>
    );
  });
  const sent = (key) => calls.filter((call) => call.key === key).map((call) => call.body);
  return { visited, calls, sent, path: () => visited.at(-1) };
}

export function closeApp() {
  cleanup();
  setAccessToken(null); // as after a reload of the page
  setTimeZone(null);
  vi.unstubAllGlobals();
}
