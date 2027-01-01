// @vitest-environment jsdom
// The Sign in and Sign up forms, and signing out
import { afterEach, expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';
import { OFFLINE, PASSWORD, click, closeApp, openApp, type } from './helpers/app';

afterEach(closeApp);

const EMAIL = 'person@example.com';
const LOGIN = 'POST /api/auth/login';
const SIGNUP = 'POST /api/auth/signup';
const signIn = (email, password) => {
  type('Email', email);
  type('Password', password);
  click('button', /^(Sign in|Try again)$/);
};
const signUp = (email, password, confirm = password) => {
  type('Email', email);
  type('Password', password);
  type('Confirm password', confirm);
  click('button', 'Create an account');
};

test('missing details or a wrong email address are explained without asking the backend', async () => {
  const app = await openApp('/login', null);
  signIn('', '');
  await screen.findByText('Enter your email and password.');
  signIn('person@example', PASSWORD);
  await screen.findByText(/Enter a valid email address/);
  expect(app.sent(LOGIN)).toEqual([]);
});

test('a wrong password is explained, and can be corrected', async () => {
  const app = await openApp('/login', null);
  signIn(EMAIL, 'Wrong1234');
  await screen.findByText(/The email or password is incorrect/);
  expect(app.path()).toBe('/login');
  signIn(` ${EMAIL} `, PASSWORD);
  await screen.findByText('No device linked');
  expect(app.path()).toBe('/dashboard');
});

test('"Stay signed in" is off unless it is ticked', async () => {
  for (const ticked of [false, true]) {
    const app = await openApp('/login', null);
    expect(screen.getByRole('checkbox', { name: /Stay signed in/ }).checked).toBe(false);
    if (ticked) click('checkbox', /Stay signed in/);
    signIn(EMAIL, PASSWORD);
    await screen.findByText('No device linked');
    expect(app.sent(LOGIN)).toEqual([{ email: EMAIL, password: PASSWORD, remember: ticked }]);
    closeApp();
  }
});

test('after signing in the person gets the page they asked for', async () => {
  const app = await openApp('/devices', null);
  expect(app.path()).toBe('/login');
  signIn(EMAIL, PASSWORD);
  await screen.findByRole('heading', { name: 'Devices' });
  expect(app.path()).toBe('/devices');
});

test.each([
  ['too many tries', () => [429, { error: 'Too many attempts. Please try again later.' }], /Too many attempts/],
  ['no connection', OFFLINE, /couldn’t reach the server/],
])('sign in explains %s', async (name, reply, message) => {
  await openApp('/login', null, { [LOGIN]: reply });
  signIn(EMAIL, PASSWORD);
  await screen.findByText(message);
  expect(screen.getByRole('button', { name: 'Try again' }).disabled).toBe(false);
});

test('the button cannot be pressed twice while the backend is answering', async () => {
  let answer;
  const waiting = new Promise((resolve) => (answer = resolve));
  const app = await openApp('/login', null, { [LOGIN]: () => waiting });
  signIn(EMAIL, PASSWORD);
  const button = await screen.findByRole('button', { name: 'Signing in...' });
  expect(button.disabled).toBe(true);
  button.click();
  answer([401, { error: 'Invalid email or password' }]);
  await screen.findByText(/The email or password is incorrect/);
  expect(app.sent(LOGIN)).toHaveLength(1);
});

test('nothing about the session is kept in the storage of the browser', async () => {
  await openApp('/login', null);
  signIn(EMAIL, PASSWORD);
  await screen.findByText('No device linked');
  expect([localStorage.length, sessionStorage.length, document.cookie]).toEqual([0, 0, '']);
});

test('signing out asks first, then ends the session', async () => {
  const app = await openApp('/dashboard', {});
  const dialog = () => within(screen.getByRole('alertdialog'));
  click('button', 'Sign out');
  dialog().getByRole('button', { name: 'Cancel' }).click();
  await screen.findByText('No device linked');
  expect(app.sent('POST /api/auth/logout')).toHaveLength(0);

  click('button', 'Sign out');
  dialog().getByRole('button', { name: 'Sign out' }).click();
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(app.path()).toBe('/login');
  expect(app.sent('POST /api/auth/logout')).toHaveLength(1);
});

test('sign up explains what is wrong without asking the backend', async () => {
  const app = await openApp('/signup', null);
  const message = () => screen.getByText('Couldn’t create your account').closest('[role]').textContent;
  for (const [email, password, confirm, text] of [
    ['', 'Passw0rd1', 'Passw0rd1', /Enter your email address/],
    ['not an address', 'Passw0rd1', 'Passw0rd1', /Enter a valid email address/],
    [EMAIL, 'Short1', 'Short1', /at least 8 characters/],
    [EMAIL, 'onlyletters', 'onlyletters', /a letter and a number/],
    [EMAIL, '1234567890', '1234567890', /a letter and a number/],
    [EMAIL, `a1${'x'.repeat(71)}`, `a1${'x'.repeat(71)}`, /at most 72 bytes/],
    [EMAIL, 'Passw0rd1', 'Passw0rd2', /do not match/],
  ]) {
    signUp(email, password, confirm);
    expect(message()).toMatch(text);
  }
  expect(app.sent(SIGNUP)).toEqual([]);
});

test('after signing up the person is told to check their email', async () => {
  const app = await openApp('/signup', null);
  signUp(` ${EMAIL} `, PASSWORD);
  await screen.findByText('Verification link sent');
  screen.getByText(EMAIL);
  expect(app.sent(SIGNUP)).toEqual([{ email: EMAIL, password: PASSWORD }]);
  click('link', 'Go to sign in');
  expect(app.path()).toBe('/login');
});

test('sign up explains a problem of the server, and can be tried again', async () => {
  await openApp('/signup', null, { [SIGNUP]: OFFLINE });
  signUp(EMAIL, PASSWORD);
  await screen.findByText(/couldn’t reach the server/);
  expect(screen.getByRole('button', { name: 'Create an account' }).disabled).toBe(false);
});
