// The first-visit tour: which steps there are on a phone and on a wider screen.
// A step with a "target" spotlights the element carrying data-tour="<target>"; without one it is a centred card.
// If the target is not on the page (or is hidden), the step falls back to a centred card, so it never breaks.

const WELCOME = {
  id: 'welcome',
  title: 'Welcome to amoNHa',
  body: 'Here is a quick look around, about a minute. You can skip it at any time.',
};

const READINGS = {
  id: 'readings',
  target: 'readings',
  title: 'Your readings',
  body: 'The latest water readings from your device show up here. Each one says Normal, Warning or Critical.',
};

// A wide screen has the sidebar, so each page gets its own step
const WIDE = [
  WELCOME,
  READINGS,
  { id: 'devices', target: 'nav-devices', title: 'Devices', body: 'Add your device with the code on its label, and set your alert limits for each sensor.' },
  { id: 'history', target: 'nav-history', title: 'History', body: 'Look back at past readings on a chart or in a table, and download them.' },
  { id: 'alerts', target: 'nav-alerts', title: 'Alerts', body: 'When a value goes outside your limits, it is listed here until it is back to normal.' },
  { id: 'profile', target: 'nav-profile', title: 'Your profile', body: 'Change your name, picture and password here.' },
];

// On a phone the pages live in the Menu, so one step covers them all
const NARROW = [
  WELCOME,
  READINGS,
  {
    id: 'menu',
    target: 'menu',
    title: 'The Menu',
    body: 'Open Menu to find Devices (add your device, set alert limits), History, Alerts and your profile.',
  },
];

export function tourSteps(wide, hasDevice) {
  const steps = wide ? WIDE : NARROW;
  const last = steps[steps.length - 1];
  // The final step also points people without a device to the next thing to do
  return steps.map((step) =>
    step === last
      ? { ...step, final: true, body: hasDevice ? step.body : `${step.body} Start by adding your device.` }
      : step
  );
}
