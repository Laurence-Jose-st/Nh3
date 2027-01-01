// Opens the real website (router, page guards, sign-in state, pages) with a pretend backend.
// Nothing leaves this computer: fetch() is replaced, and an address that is not listed below fails the test.
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../../src/App';
import AuthProvider from '../../src/auth/AuthProvider';

const USER = {
  id: '1', email: 'person@example.com', emailVerified: true, role: 'user', mustChangePassword: false, displayName: null,
  timeZone: null, avatar: 'a1', profileDone: true, onboardingHidden: true, createdAt: '2026-12-01T00:00:00Z',
};

// Opens path as the given user (only the fields that differ from USER), or as a visitor with null.
// Returns { visited, path(), calls }: the addresses the app went through, the current one, and the API calls.
export async function openApp(path, fields) {
  let user = fields && { ...USER, ...fields };
  const calls = [];
  const replies = {
    'POST /api/auth/refresh': () => (user ? [200, { accessToken: 'test', user }] : [401, { error: 'Not logged in' }]),
    'POST /api/auth/change-password': () => {
      user = { ...user, mustChangePassword: false };
      return [200, { accessToken: 'test', user }];
    },
    'POST /api/auth/profile': () => {
      user = { ...user, profileDone: true };
      return [200, { user }];
    },
    'GET /api/devices': () => [200, []],
    'GET /api/admin/devices': () => [200, []],
  };
  vi.stubGlobal('fetch', async (url, { method = 'GET', body } = {}) => {
    const key = `${method} ${new URL(url).pathname}`;
    calls.push({ key, body: body && JSON.parse(body) });
    if (!replies[key]) throw new Error(`The pretend backend has no reply for ${key}`);
    const [status, data] = replies[key]();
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
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Recorder />
          <App />
        </AuthProvider>
      </MemoryRouter>
    );
  });
  return { visited, calls, path: () => visited.at(-1) };
}

export function closeApp() {
  cleanup();
  vi.unstubAllGlobals();
}
