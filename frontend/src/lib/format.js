import { toDateInput } from './dates';
import { shownTimeZone } from './timeZones';

// Dates and times are shown in the time zone of the profile, or else the one of the browser (see timeZones.js).

// "5 minutes ago", for last seen times
export function timeAgo(value, now = Date.now()) {
  if (!value) return 'No data yet';
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

// The one clock format of the whole website: 12-hour with AM or PM, for example "6:20 PM"
const CLOCK_OPTIONS = { hour: 'numeric', minute: '2-digit', hour12: true };

// "10:42 AM"
export function formatClock(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('en-US', { ...CLOCK_OPTIONS, timeZone: shownTimeZone() });
}

// "Dec 26", or "Dec 26, 2025" when it is not the current year
export function formatDay(value, now = Date.now()) {
  const sameYear = toDateInput(value).slice(0, 4) === toDateInput(now).slice(0, 4);
  return new Date(value).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
    timeZone: shownTimeZone(),
  });
}

// "Today, 10:42 AM", "Yesterday, 10:42 AM" or "Dec 26, 10:42 AM"
export function formatWhen(value, now = Date.now()) {
  if (!value) return '';
  const days = (Date.parse(toDateInput(now)) - Date.parse(toDateInput(value))) / 86400000;
  if (days === 0) return `Today, ${formatClock(value)}`;
  if (days === 1) return `Yesterday, ${formatClock(value)}`;
  return `${formatDay(value, now)}, ${formatClock(value)}`;
}

// "Dec 29, 11:42 AM" (the Alerts page; always the date, never "Today")
export function formatDateTime(value) {
  if (!value) return '';
  return `${formatDay(value)}, ${formatClock(value)}`;
}

// Same rule as the backend: 3 to 32 characters, letters, numbers or dashes
export const DEVICE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/;

// "Dec 29 · 6:20 PM"
export function formatStamp(value) {
  if (!value) return '';
  return `${formatDay(value)} · ${formatClock(value)}`;
}

// "Dec 29 · 6:20:05 PM": with seconds, because a device can send several readings a minute (the History page).
// In a narrow column it can only break onto a new line between the date and the time.
export function formatReadingTime(value) {
  const time = new Date(value).toLocaleTimeString('en-US', { ...CLOCK_OPTIONS, second: '2-digit', timeZone: shownTimeZone() });
  const unbroken = (text) => text.replace(/ /g, '\u00a0');
  return `${unbroken(`${formatDay(value)} ·`)} ${unbroken(time)}`;
}
