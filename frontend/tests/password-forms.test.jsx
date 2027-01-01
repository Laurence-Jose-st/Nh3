// @vitest-environment jsdom
// Forgot password, Reset password, Change password, and the "Change" box on the Profile page
import { afterEach, expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';
import { OFFLINE, PASSWORD, click, closeApp, openApp, type } from './helpers/app';

afterEach(closeApp);

const EMAIL = 'person@example.com';
const TOKEN = 'f'.repeat(64);
const NEW = 'Newpass123';
const FORGOT = 'POST /api/auth/forgot-password';
const RESET = 'POST /api/auth/reset-password';
const CHANGE = 'POST /api/auth/change-password';
const LINK = 'POST /api/auth/password-link';
const reset = (next, confirm = next) => {
  type('New password', next);
  type('Confirm new password', confirm);
  click('button', 'Update password');
};
const change = (current, next, confirm = next) => {
  type('Current password', current);
  reset(next, confirm);
};

test('forgot password checks the address, then says the same for every address', async () => {
  const app = await openApp('/forgot-password', null);
  click('button', 'Send reset link');
  await screen.findByText('Enter your email address.');
  expect(app.sent(FORGOT)).toEqual([]);
  type('Email', ` ${EMAIL} `);
  click('button', 'Send reset link');
  await screen.findByText(/has an account, we sent a link/);
  expect(app.sent(FORGOT)).toEqual([{ email: EMAIL }]);
});

test('forgot password explains a missing connection', async () => {
  await openApp('/forgot-password', null, { [FORGOT]: OFFLINE });
  type('Email', EMAIL);
  click('button', 'Send reset link');
  await screen.findByText(/couldn’t reach the server/);
});

test('reset password checks the new password, saves it, and signs this browser out', async () => {
  const app = await openApp(`/reset-password?token=${TOKEN}`, {}, { [RESET]: () => [200, { ok: true }] });
  reset('short');
  await screen.findByText(/at least 8 characters/);
  reset(NEW, 'Different123');
  await screen.findByText('Passwords don’t match.');
  expect(app.sent(RESET)).toEqual([]);

  reset(NEW);
  await screen.findByText('Password updated');
  expect(app.sent(RESET)).toEqual([{ token: TOKEN, newPassword: NEW }]);
  click('link', 'Go to sign in');
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(app.path()).toBe('/login');
});

test('a reset link that is not complete or no longer works offers a new one', async () => {
  await openApp('/reset-password', null);
  await screen.findByText('This link doesn’t work');
  closeApp();
  const app = await openApp(`/reset-password?token=${TOKEN}`, null, { [RESET]: () => [400, { error: 'This link has expired.' }] });
  reset(NEW);
  await screen.findByText('This link doesn’t work');
  click('link', 'Send a new link');
  expect(app.path()).toBe('/forgot-password');
});

test('change password points at the field that is wrong, without asking the backend', async () => {
  const app = await openApp('/change-password', {});
  const described = (label) => {
    const field = screen.getByLabelText(label, { selector: 'input' });
    return field.getAttribute('aria-invalid') === 'true' && document.getElementById(field.getAttribute('aria-describedby')).textContent;
  };
  change('', NEW);
  expect(described('Current password')).toBe('Enter your current password.');
  change(PASSWORD, 'short');
  expect(described('New password')).toMatch(/at least 8 characters/);
  expect(described('Current password')).toBe(false);
  change(PASSWORD, NEW, 'Different123');
  expect(described('Confirm new password')).toBe('Passwords don’t match.');
  expect(app.sent(CHANGE)).toEqual([]);
});

test('a wrong current password is explained and does not sign the person out', async () => {
  const app = await openApp('/change-password', {}, { [CHANGE]: () => [401, { error: 'Current password is incorrect', code: 'wrong_password' }] });
  change('Wrong1234', NEW);
  await screen.findByText('Current password is incorrect.');
  expect(app.path()).toBe('/change-password');
});

test('after the change the person stays signed in and goes back to the Profile page', async () => {
  const app = await openApp('/change-password', {});
  change(PASSWORD, NEW);
  await screen.findByText('Password updated successfully.');
  expect(app.sent(CHANGE)).toEqual([{ currentPassword: PASSWORD, newPassword: NEW }]);
  click('link', 'Back to Profile');
  expect(app.path()).toBe('/profile');
});

test('"Change" on the Profile page sends nothing until "Email me a link" is chosen', async () => {
  const app = await openApp('/profile', {});
  const box = () => within(screen.getByRole('dialog'));
  click('button', /^Change/);
  box().getByText(/you can choose a new password/);
  expect(app.sent(LINK)).toHaveLength(0);
  expect(box().queryByText(new RegExp(EMAIL))).toBeNull(); // the address stays hidden

  click('button', 'Email me a link');
  await screen.findByText('Check your inbox');
  expect(app.sent(LINK)).toHaveLength(1);
  click('button', 'Done');
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('the "Change" box explains a failed email, and leads to the form for the current password', async () => {
  const app = await openApp('/profile', {}, { [LINK]: () => [502, { error: 'We could not send the email. Please try again later.' }] });
  click('button', /^Change/);
  click('button', 'Email me a link');
  await screen.findByText(/We could not send the email/);
  click('link', 'Use my current password');
  expect(app.path()).toBe('/change-password');
});
