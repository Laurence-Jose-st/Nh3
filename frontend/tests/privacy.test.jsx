// @vitest-environment jsdom
// The Privacy page: open to everyone, and easy to find before signing up
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { click, closeApp, OFFLINE, openApp } from './helpers/app';
import * as config from '../src/config';

// Newer browsers return a promise from scrollTo. An effect that passes it on to React breaks the page when it closes,
// and at once in development.
beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => Promise.resolve());
  vi.spyOn(console, 'error');
});
afterEach(() => {
  closeApp();
  const errors = console.error.mock.calls.map((call) => call.join(' '));
  vi.restoreAllMocks();
  expect(errors, 'errors in the console').toEqual([]);
});

const heading = () => screen.findByRole('heading', { level: 1, name: 'Privacy' });

test.each([
  ['a visitor', null, {}],
  ['a visitor while the backend is down', null, { 'POST /api/auth/refresh': OFFLINE }],
  ['a signed-in user', {}, {}],
  ['an admin with a temporary password', { role: 'admin', mustChangePassword: true, profileDone: false }, {}],
])('%s can read it', async (name, user, changes) => {
  const app = await openApp('/privacy', user, changes);
  await heading();
  expect(app.path()).toBe('/privacy');
  expect(document.title).toBe('Privacy · amoNHa');
});

test.each(['/', '/login', '/signup'])('%s links to it, and it opens at the top', async (path) => {
  const app = await openApp(path, null);
  click('link', 'Privacy');
  await heading();
  expect(app.path()).toBe('/privacy');
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
});

test('it opens in development too, where React runs every effect twice, and it can be left again', async () => {
  const app = await openApp('/privacy', null, {}, { strict: true });
  await heading();
  click('link', 'Back to amoNHa');
  await screen.findByRole('heading', { level: 1, name: /ammonia level/ });
  expect(app.path()).toBe('/');
});

test('it answers the questions people have, and says where to ask for deletion', async () => {
  await openApp('/privacy', null);
  await heading();
  const section = (name) => within(screen.getByRole('region', { name })).getAllByText(/./).map((e) => e.textContent).join(' ');
  expect(section('What we keep')).toMatch(/email address.*password.*time zone.*readings.*limits.*alerts/is);
  expect(section('Who can see it')).toMatch(/owner.*admins/is);
  expect(section('Who can see it')).toMatch(/Supabase.*EMQX.*Render.*Vercel.*Gmail/is);
  expect(section('How long we keep it')).toMatch(/do not delete anything after a set time.*until you ask/is);
  expect(section('Cookies')).toMatch(/one cookie.*30 days/is);
  const mail = within(screen.getByRole('region', { name: 'Ask for deletion' })).getByRole('link');
  expect(config.CONTACT_EMAIL).toMatch(/^\S+@\S+$/);
  expect([mail.textContent, mail.getAttribute('href')]).toEqual([config.CONTACT_EMAIL, `mailto:${config.CONTACT_EMAIL}`]);
});
