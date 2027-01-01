// @vitest-environment jsdom
// The welcome tour: when it starts, its 7 steps, and how it ends
import { afterEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { OFFLINE, click, closeApp, openApp } from './helpers/app';

afterEach(() => {
  closeApp();
  vi.restoreAllMocks();
});

const SAVE = 'POST /api/auth/onboarding';
const NEW_USER = { onboardingHidden: false };
// Title of each step, and the menu item it lights up
const STEPS = [
  ['Welcome to amoNHa', null],
  ['Dashboard', 'nav-dashboard'],
  ['History', 'nav-history'],
  ['Alerts', 'nav-alerts'],
  ['Devices', 'nav-devices'],
  ['Your profile', 'nav-profile'],
  ['Take the tour', 'nav-tour'],
];

// jsdom draws nothing, so this stands in for the screen. On a wide screen only the sidebar is visible, on a phone
// only the Menu (when it is open). Each menu item gets its own place: 100 px lower for each step.
function open(path, fields, { wide = true, changes } = {}) {
  vi.stubGlobal('matchMedia', (query) => ({
    matches: query.includes('min-width') && wide,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function rects() {
    return this.closest(wide ? '[aria-label="Sidebar"]' : '#mobile-menu') ? [{}] : [];
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
    const top = 100 * STEPS.findIndex(([, name]) => name && name === this.getAttribute('data-tour'));
    return { top, left: 10, right: 210, bottom: top + 44, width: 200, height: 44 };
  });
  return openApp(path, fields, changes);
}

const tour = () => within(screen.getByRole('dialog'));
const isOpen = () => screen.queryByText(/^Step \d of \d$/) !== null;
const next = () => fireEvent.click(tour().getByRole('button', { name: /^(Start tour|Next|Finish)$/ }));
// Waits for a step and checks that its menu item is lit up
async function expectStep(index) {
  const [title, name] = STEPS[index];
  await waitFor(() => {
    tour().getByText(`Step ${index + 1} of 7`);
    tour().getByRole('heading', { name: title });
    const light = document.querySelector('[style*="box-shadow"]');
    expect(light && light.style.top).toBe(name && `${100 * index - 8}px`);
  });
}

test.each([['a wide screen', true], ['a phone', false]])('a new user gets all 7 steps on %s, and it is saved at the end', async (name, wide) => {
  const app = await open('/dashboard', NEW_USER, { wide });
  for (let i = 0; i < STEPS.length; i += 1) {
    await expectStep(i);
    // On a phone the Menu opens by itself for the tour
    expect(document.getElementById('mobile-menu') !== null).toBe(!wide);
    expect(app.sent(SAVE)).toEqual([]);
    next();
  }
  await waitFor(() => expect(app.sent(SAVE)).toEqual([{ hidden: true }]));
  expect(isOpen()).toBe(false);
  expect(document.getElementById('mobile-menu')).toBeNull();
  expect(app.visited).toEqual(['/dashboard']);
});

test('Back goes one step back', async () => {
  await open('/dashboard', NEW_USER);
  await expectStep(0);
  expect(tour().queryByRole('button', { name: 'Back' })).toBeNull();
  next();
  await expectStep(1);
  next();
  await expectStep(2);
  click('button', 'Back');
  await expectStep(1);
});

test.each([
  ['"Skip tour"', () => click('button', 'Skip tour')],
  ['the Escape key', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
])('%s ends the tour, and it does not come back', async (name, skip) => {
  const app = await open('/dashboard', NEW_USER);
  next();
  await expectStep(1);
  skip();
  await waitFor(() => expect(app.sent(SAVE)).toEqual([{ hidden: true }]));
  expect(isOpen()).toBe(false);
  click('link', 'Devices');
  await screen.findByRole('heading', { name: 'Devices' });
  click('link', 'Dashboard');
  await screen.findByText('No device linked');
  expect(isOpen()).toBe(false);
});

test('when the end of the tour cannot be saved it still closes, and stays away during this visit', async () => {
  await open('/dashboard', NEW_USER, { changes: { [SAVE]: OFFLINE } });
  await expectStep(0);
  await act(async () => click('button', 'Skip tour'));
  click('link', 'Devices');
  await screen.findByRole('heading', { name: 'Devices' });
  click('link', 'Dashboard');
  await screen.findByText('No device linked');
  expect(isOpen()).toBe(false);
});

test.each([
  ['someone who has seen it', {}],
  ['an admin', { role: 'admin', onboardingHidden: false }],
])('the tour does not start for %s', async (name, fields) => {
  await open('/dashboard', fields);
  await screen.findByText('No device linked');
  expect(isOpen()).toBe(false);
});

test('an admin has no "Take the tour"', async () => {
  await open('/dashboard', { role: 'admin' });
  await screen.findByText('No device linked');
  expect(screen.queryByRole('button', { name: 'Take the tour' })).toBeNull();
});

test('the tour waits for the profile step', async () => {
  const app = await open('/dashboard', { ...NEW_USER, profileDone: false });
  expect(app.path()).toBe('/profile/setup');
  expect(isOpen()).toBe(false);
  await act(async () => click('button', 'Skip for now'));
  await expectStep(0);
});

test('"Take the tour" starts it again from any page, at step 1 on the Dashboard', async () => {
  const app = await open('/profile', {});
  click('button', 'Take the tour');
  await waitFor(() => expect(app.path()).toBe('/dashboard'));
  await expectStep(0);
  expect(app.sent(SAVE)).toEqual([{ hidden: false }]);
  click('button', 'Skip tour');
  await waitFor(() => expect(app.sent(SAVE)).toEqual([{ hidden: false }, { hidden: true }]));
  expect(isOpen()).toBe(false);
});

test('the keyboard stays inside the card', async () => {
  await open('/dashboard', NEW_USER);
  await expectStep(0);
  const start = tour().getByRole('button', { name: 'Start tour' });
  const skip = tour().getByRole('button', { name: 'Skip tour' });
  expect(document.activeElement).toBe(start);
  fireEvent.keyDown(start, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(skip);
  fireEvent.keyDown(skip, { key: 'Tab' });
  expect(document.activeElement).toBe(start);
});
