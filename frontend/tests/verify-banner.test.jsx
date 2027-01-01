// @vitest-environment jsdom
// The "Verify your email" banner hides the address until the eye button is pressed
import { afterEach, expect, test } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { closeApp, openApp } from './helpers/app';

afterEach(closeApp);

const EMAIL = 'person@example.com';
const MASKED = 'pe••••••on@example.com';

// The banner on screen, found by its title
const banner = () => within(screen.getByText('Verify your email').closest('[role]'));

test('the banner hides the address, and the eye button shows and hides it', async () => {
  await openApp('/dashboard', { emailVerified: false });
  expect(document.body.textContent).not.toContain(EMAIL);
  banner().getByText(MASKED);

  fireEvent.click(banner().getByRole('button', { name: 'Show email address' }));
  banner().getByText(EMAIL);
  fireEvent.click(banner().getByRole('button', { name: 'Hide email address' }));
  expect(document.body.textContent).not.toContain(EMAIL);
});

test('the address stays hidden after "Resend email"', async () => {
  const app = await openApp('/dashboard', { emailVerified: false });
  fireEvent.click(banner().getByRole('button', { name: 'Resend email' }));
  await screen.findByText(/We sent a new link to/);
  banner().getByText(MASKED);
  expect(document.body.textContent).not.toContain(EMAIL);
  expect(app.calls.filter((call) => call.key === 'POST /api/auth/resend-verification')).toHaveLength(1);
});

test('there is no banner once the email is verified', async () => {
  await openApp('/dashboard', {});
  expect(screen.queryByText('Verify your email')).toBeNull();
});
