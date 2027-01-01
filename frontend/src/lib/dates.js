const pad = (n) => String(n).padStart(2, '0');

// A Date as "YYYY-MM-DD" in the user's own time zone (the format of a date input)
export function toDateInput(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Last 7 days, including today
export function defaultRange(now = new Date()) {
  const from = new Date(now);
  from.setDate(from.getDate() - 6);
  return { from: toDateInput(from), to: toDateInput(now) };
}

// The days a chart shows. It needs a start: without one, it shows the last 7 days up to "to" (or up to today).
export function chartRange(from, to, now = new Date()) {
  if (from) return { from, to };
  const end = to && to < toDateInput(now) ? new Date(`${to}T12:00:00`) : now;
  return defaultRange(end);
}

// "2026-12-21" -> ISO time of the start / end of that day in the user's time zone
export function startOfDayISO(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0).toISOString();
}

export function endOfDayISO(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 23, 59, 59, 999).toISOString();
}
