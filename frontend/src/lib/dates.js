import { wallClock } from './timeZones';

// Days are "YYYY-MM-DD" (the format of a date input), in the time zone that the website shows.
const DAY_MS = 86400000;

// The day of a moment
export function toDateInput(date) {
  return new Date(wallClock(new Date(date).getTime())).toISOString().slice(0, 10);
}

export function addDays(day, count) {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

// Last 7 days, including today
export function defaultRange(now = new Date()) {
  const to = toDateInput(now);
  return { from: addDays(to, -6), to };
}

// The days a chart shows. It needs a start: without one, it shows the last 7 days up to "to" (or up to today).
export function chartRange(from, to, now = new Date()) {
  if (from) return { from, to };
  const today = toDateInput(now);
  const end = to && to < today ? to : today;
  return { from: addDays(end, -6), to: end };
}

// The moment a day starts. On the day the clocks change, midnight can come twice (the first one counts) or not at all
// (the day then starts at the moment of the change).
function startOfDay(day) {
  const midnight = Date.parse(day);
  const offset = (ms) => wallClock(ms) - ms;
  const before = midnight - offset(midnight - DAY_MS);
  const after = midnight - offset(midnight + DAY_MS);
  const shown = [before, after].filter((ms) => wallClock(ms) === midnight);
  return shown.length > 0 ? Math.min(...shown) : before;
}

// "2026-12-21" -> ISO time of the start / end of that day
export function startOfDayISO(day) {
  return new Date(startOfDay(day)).toISOString();
}

export function endOfDayISO(day) {
  return new Date(startOfDay(addDays(day, 1)) - 1).toISOString();
}
