const FALLBACK = [
  'UTC', 'Asia/Manila', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Bangkok',
  'Asia/Jakarta', 'Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York',
  'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Australia/Sydney', 'Pacific/Auckland',
];

// The time zone this browser uses, for example "Asia/Manila". Empty if the browser does not say.
export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

// The time zone that the whole website shows times in: the one of the profile, or else the one of the browser
let profileTimeZone = null;

// Called by AuthProvider. Empty, or a time zone that this browser does not know, means the one of the browser.
export function setTimeZone(value) {
  if ((value || null) === profileTimeZone) return;
  profileTimeZone = null;
  try {
    if (value) new Intl.DateTimeFormat('en-US', { timeZone: value });
    profileTimeZone = value || null;
  } catch {
    // not known here
  }
}

// Its name, or undefined (which Intl reads as "the one of the browser") if the browser does not say
export function shownTimeZone() {
  return profileTimeZone || browserTimeZone() || undefined;
}

// The clock on the wall in that time zone: the date and time shown there at a moment, written as if it were UTC
// (in milliseconds).
export function wallClock(ms) {
  const numeric = 'numeric';
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: shownTimeZone(), hourCycle: 'h23', year: numeric, month: numeric, day: numeric, hour: numeric, minute: numeric, second: numeric,
  });
  const part = Object.fromEntries(format.formatToParts(ms).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

// All time zone names the browser knows (older browsers get a short list). The current value is always included.
export function timeZoneList(current) {
  let list = FALLBACK;
  try {
    if (typeof Intl.supportedValuesOf === 'function') list = Intl.supportedValuesOf('timeZone');
  } catch {
    // keep the short list
  }
  const set = new Set(list);
  if (!set.has('UTC')) set.add('UTC');
  if (current) set.add(current);
  return [...set].sort((a, b) => a.localeCompare(b));
}
