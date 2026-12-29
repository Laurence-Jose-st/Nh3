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
export const CLOCK_OPTIONS = { hour: 'numeric', minute: '2-digit', hour12: true };

// "10:42 AM" in the user's own time zone
export function formatClock(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('en-US', CLOCK_OPTIONS);
}

// "Today, 10:42 AM", "Yesterday, 10:42 AM" or "Dec 26, 10:42 AM" in the user's own time zone
export function formatWhen(value, now = Date.now()) {
  if (!value) return '';
  const date = new Date(value);
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(date)) / 86400000);
  if (days === 0) return `Today, ${formatClock(value)}`;
  if (days === 1) return `Yesterday, ${formatClock(value)}`;
  const day = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${day}, ${formatClock(value)}`;
}

// "Dec 29, 11:42 AM" in the user's own time zone (the Alerts page; always the date, never "Today")
export function formatDateTime(value) {
  if (!value) return '';
  const day = new Date(value).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${day}, ${formatClock(value)}`;
}

// Same rule as the backend: 3 to 32 characters, letters, numbers or dashes
export const DEVICE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/;

// "Dec 29 · 6:20 PM" in the user's own time zone
export function formatStamp(value) {
  if (!value) return '';
  const date = new Date(value);
  const day = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${day} · ${formatClock(value)}`;
}
