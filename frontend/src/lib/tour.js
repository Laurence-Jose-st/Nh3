// The welcome tour. It stays on the Dashboard and goes down the menu lighting up one item at a time, and ends on the restart row.
// A step with "targets" spotlights the first element carrying one of those data-tour names that is on screen.
// If none is found, the step shows as a centred card, so it never breaks.
// "menu: true" steps point into the phone Menu, which opens by itself for them (the sidebar is always visible
// on a wide screen, so nothing opens there).

const STEPS = [
  {
    id: 'welcome',
    menu: true,
    title: 'Welcome to amoNHa',
    body: 'Here is a quick look around the menu, about a minute. You can skip it at any time.',
  },
  {
    id: 'dashboard',
    targets: ['nav-dashboard'],
    menu: true,
    title: 'Dashboard',
    body: 'Your latest water readings. Each one says Normal, Warning or Critical.',
  },
  {
    id: 'history',
    targets: ['nav-history'],
    menu: true,
    title: 'History',
    body: 'Look back at past readings by date range, and download them.',
  },
  {
    id: 'alerts',
    targets: ['nav-alerts'],
    menu: true,
    title: 'Alerts',
    body: 'When a value goes outside your limits, it is listed here until it is back to normal.',
  },
  {
    id: 'devices',
    targets: ['nav-devices'],
    menu: true,
    title: 'Devices',
    body: 'Add your device with the code on its label, then set alert limits for each sensor.',
  },
  {
    id: 'profile',
    targets: ['nav-profile'],
    menu: true,
    title: 'Your profile',
    body: 'Your picture and name open your profile, where you can change them and your password.',
  },
  {
    id: 'tour',
    targets: ['nav-tour'],
    menu: true,
    title: 'Take the tour',
    body: 'You can take this tour again any time from here. That’s the tour!',
  },
].map((step) => ({ ...step, path: '/dashboard', targets: step.targets || [] }));

// The same steps on every screen size (the argument is kept so callers do not change)
export function tourSteps() {
  return STEPS;
}
