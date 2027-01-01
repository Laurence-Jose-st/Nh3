const DAY_MS = 24 * 60 * 60 * 1000;

function validTimeZone(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Returns a function that reads the clock on the wall in that time zone: it takes a moment (in milliseconds), and
// gives the date and time shown there, written as if it were UTC.
function wallClock(timeZone) {
  const numeric = 'numeric';
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: numeric, month: numeric, day: numeric, hour: numeric, minute: numeric, second: numeric,
  });
  return (ms) => {
    const part = {};
    for (const { type, value } of format.formatToParts(ms)) part[type] = Number(value);
    return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
  };
}

// Returns a function that turns a moment into "2026-12-29 18:20:05" in that time zone (a form that spreadsheets read as a date)
function localTime(timeZone) {
  const wall = wallClock(timeZone);
  return (date) => new Date(wall(date.getTime())).toISOString().slice(0, 19).replace('T', ' ');
}

// When each point of a chart starts, from the one that holds "from" until "to". Points of a day start at midnight in the
// time zone, points of 6 hours at midnight, 6 AM, noon and 6 PM, and so on.
function bucketStarts(from, to, seconds, timeZone) {
  const wall = wallClock(timeZone);
  const offset = (ms) => wall(ms) - Math.floor(ms / 1000) * 1000;
  const size = seconds * 1000;
  const first = Math.floor((from.getTime() + offset(from.getTime())) / size) * size;
  const starts = [];

  // Up to an hour, every point is equally long: changing the clocks moves them by whole hours
  if (seconds <= 3600) {
    for (let ms = first - offset(from.getTime()); ms <= to.getTime(); ms += size) starts.push(new Date(ms));
    return starts;
  }
  for (let local = first; ; local += size) {
    // The moment when the clock shows this time, with the offset of before or after a change of the clocks. If it shows
    // it twice, the first one counts. If it skips it, "before" is the moment of the change.
    const before = local - offset(local - DAY_MS);
    const after = local - offset(local + DAY_MS);
    const shown = [before, after].filter((ms) => wall(ms) === local);
    const ms = shown.length > 0 ? Math.min(...shown) : before;
    if (ms > to.getTime()) return starts;
    starts.push(new Date(ms));
  }
}

module.exports = { validTimeZone, localTime, bucketStarts };
