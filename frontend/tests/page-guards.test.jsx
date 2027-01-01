// @vitest-environment jsdom
// Which page each kind of person ends up on
import { afterEach, expect, test } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { closeApp, openApp } from './helpers/app';

afterEach(closeApp);

const type = (label, value) => fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { value } });
const NEW_ADMIN = { role: 'admin', mustChangePassword: true, profileDone: false };

test('a newly seeded admin changes the password, then sets up the profile, then reaches the Dashboard', async () => {
  const app = await openApp('/dashboard', NEW_ADMIN);
  expect(app.path()).toBe('/change-password');
  await screen.findByText(/Change your temporary password/);

  type('Current password', 'Temporary-123');
  type('New password', 'Newpass123');
  type('Confirm new password', 'Newpass123');
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
  await screen.findByText('Password updated successfully.');
  expect(app.path()).toBe('/change-password');

  fireEvent.click(screen.getByRole('link', { name: 'Back to Dashboard' }));
  await screen.findByText('Set up your profile');
  fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
  await screen.findByText('No device linked');
  expect(app.visited).toEqual(['/dashboard', '/change-password', '/dashboard', '/profile/setup', '/dashboard']);
});

test.each(['/', '/login', '/profile', '/profile/setup', '/admin/devices', '/devices'])(
  'with a temporary password, %s leads to Change password',
  async (path) => {
    const app = await openApp(path, NEW_ADMIN);
    expect(app.path()).toBe('/change-password');
  }
);

test('choosing the temporary password again explains the problem on both password pages', async () => {
  const app = await openApp('/change-password', NEW_ADMIN);
  for (const label of ['Current password', 'New password', 'Confirm new password']) type(label, 'Temporary-123');
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
  await screen.findByText(/different from the temporary one/);
  expect(app.path()).toBe('/change-password');
  closeApp();

  await openApp(`/reset-password?token=${'f'.repeat(64)}`, null);
  for (const label of ['New password', 'Confirm new password']) type(label, 'Temporary-123');
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
  await screen.findByText(/different from the temporary one/);
});

test('a new user with a verified email gets the profile step once, then the page they wanted', async () => {
  const app = await openApp('/devices', { profileDone: false });
  expect(app.path()).toBe('/profile/setup');
  fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
  await screen.findByRole('heading', { name: 'Devices' });
  expect(app.path()).toBe('/devices');
  expect(app.calls.find((call) => call.key === 'POST /api/auth/profile').body).toEqual({ skip: true });
});

test('the profile step waits until the email is verified', async () => {
  const app = await openApp('/dashboard', { profileDone: false, emailVerified: false });
  expect(app.path()).toBe('/dashboard');
});

test.each(['/dashboard', '/history', '/alerts', '/devices', '/add-device', '/profile', '/profile/setup', '/change-password', '/admin/devices'])(
  'a visitor who opens %s is asked to sign in',
  async (path) => {
    const app = await openApp(path, null);
    expect(app.path()).toBe('/login');
  }
);

test('only an admin can open Admin Devices', async () => {
  expect((await openApp('/admin/devices', {})).path()).toBe('/dashboard');
  closeApp();
  expect((await openApp('/admin/devices', { role: 'admin' })).path()).toBe('/admin/devices');
});
