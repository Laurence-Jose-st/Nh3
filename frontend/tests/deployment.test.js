// @vitest-environment jsdom
// The website on Vercel: which addresses go to the backend, and where the website looks for it
import { afterEach, expect, test, vi } from 'vitest';
import settings from '../vercel.json';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

// Where Vercel sends an address that is not a file: the first rule that fits counts
function sentTo(address) {
  for (const { source, destination } of settings.rewrites) {
    const found = address.match(new RegExp(`^${source.replace('/:path*', '(?:/(.*))?')}$`));
    if (found) return destination.replace(':path*', found[1] || '');
  }
  return null;
}

test.each([
  ['/api/auth/login', 'https://amonha.onrender.com/api/auth/login'],
  ['/api/devices/NH3-1/history', 'https://amonha.onrender.com/api/devices/NH3-1/history'],
  ['/privacy', '/index.html'],
  ['/reset-password', '/index.html'],
  ['/devices/NH3-1/settings', '/index.html'],
  ['/apidocs', '/index.html'],
])('Vercel sends %s to %s', (address, destination) => {
  expect(sentTo(address)).toBe(destination);
});

test('Vercel adds the secret to /api requests, from its settings, and then goes on to the rules above', () => {
  expect(settings.routes).toHaveLength(1);
  const [route] = settings.routes;
  expect(route.continue).toBe(true);
  expect(route.dest).toBeUndefined();
  expect('/api/auth/login').toMatch(new RegExp(`^${route.src}$`));
  expect('/privacy').not.toMatch(new RegExp(`^${route.src}$`));
  expect(route.transforms).toEqual([
    { type: 'request.headers', op: 'set', target: { key: 'x-proxy-secret' }, args: '$PROXY_SECRET', env: ['PROXY_SECRET'] },
  ]);
});

// Loads lib/api.js with these settings, and returns the address that it asks
async function askedAddress({ dev, url }) {
  vi.stubEnv('DEV', dev);
  vi.stubEnv('VITE_API_URL', url);
  vi.resetModules();
  const fetch = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  const { api } = await import('../src/lib/api.js');
  await api('/api/devices');
  return fetch.mock.calls[0][0];
}

test('the built website asks its own address, so it needs no setting', async () => {
  expect(await askedAddress({ dev: false, url: undefined })).toBe('/api/devices');
});

test('npm run dev asks the backend on this computer', async () => {
  expect(await askedAddress({ dev: true, url: undefined })).toBe('http://localhost:3000/api/devices');
});

test('VITE_API_URL still counts when it is set', async () => {
  expect(await askedAddress({ dev: false, url: 'https://amonha.vercel.app' })).toBe('https://amonha.vercel.app/api/devices');
});
