// @vitest-environment jsdom
// The page that the link in the verification email opens
import { afterEach, expect, test } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { PASSWORD, VERIFY_TOKEN, closeApp, openApp } from './helpers/app';

afterEach(closeApp);

const LINK = `/verify-email?token=${VERIFY_TOKEN}`;
const field = () => screen.getByLabelText('Password', { selector: 'input' });
const submit = (value) => {
  fireEvent.change(field(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
};
const verifyCalls = (app) => app.calls.filter((call) => call.key === 'POST /api/auth/verify-email');

test('a visitor enters the password of the account, and a wrong one can be corrected', async () => {
  const app = await openApp(LINK, null);
  await screen.findByText(/Enter the password/);
  submit('');
  await screen.findByText('Enter your password.');
  expect(verifyCalls(app)).toHaveLength(1);
  submit('Wrong1234');
  await screen.findByText(/password is incorrect/);
  submit(PASSWORD);
  await screen.findByText('Email verified');
  expect(screen.getByRole('link', { name: 'Go to sign in' })).toBeTruthy();
});

test('the page tells someone who does not know the password what to do', async () => {
  await openApp(LINK, null);
  await screen.findByText(/Didn’t create this account/);
  expect(screen.getByRole('link', { name: 'Choose a new password' }).getAttribute('href')).toBe('/forgot-password');
});

test('someone signed in as that account is verified without a password', async () => {
  const app = await openApp(LINK, { emailVerified: false });
  await screen.findByText('Email verified');
  expect(verifyCalls(app)).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Go to Dashboard' })).toBeTruthy();
});

test('a link that has expired or is not complete says so, and asks for no password', async () => {
  await openApp(`/verify-email?token=${'b'.repeat(64)}`, null);
  await screen.findByText(/This link has expired/);
  expect(screen.queryByLabelText('Password', { selector: 'input' })).toBeNull();
  closeApp();
  await openApp('/verify-email', null);
  await screen.findByText(/The link is not valid/);
});
