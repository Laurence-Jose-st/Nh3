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

// Same rule as the backend: 3 to 32 characters, letters, numbers or dashes
export const DEVICE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/;
