import { CLOCK_OPTIONS } from './format';

export const RANGES = [
  { key: '1h', label: '1 hour' },
  { key: '6h', label: '6 hours' },
  { key: '24h', label: '24 hours' },
  { key: '7d', label: '7 days' },
];

export function rangeLabel(key) {
  const found = RANGES.find((range) => range.key === key);
  return found ? found.label : key;
}

// Gives every time bucket in the range a point, with null where the device sent nothing,
// so the chart line breaks at gaps instead of drawing a straight line across them.
export function fillBuckets(series) {
  const size = series.bucketSeconds * 1000;
  const from = new Date(series.from).getTime();
  const to = new Date(series.to).getTime();
  const byTime = new Map(series.points.map((point) => [new Date(point.t).getTime(), point]));

  const filled = [];
  for (let t = Math.floor(from / size) * size; t <= to; t += size) {
    const point = byTime.get(t);
    filled.push({
      t,
      avg: point ? point.avg : null,
      min: point ? point.min : null,
      max: point ? point.max : null,
      range: point ? [point.min, point.max] : null,
    });
  }
  return filled;
}

// The reading that went furthest past a limit: { t, value }, or null when all stayed within the limits.
// Uses the lowest and highest reading of each point, because a short spike disappears in the average.
export function furthestPastLimit(points, upper, lower) {
  let worst = null;
  let worstPast = 0;
  for (const { t, avg, min, max } of points) {
    if (avg === null) continue;
    const above = upper !== null ? max - upper : 0;
    const below = lower !== null ? lower - min : 0;
    if (Math.max(above, below) > worstPast) {
      worstPast = Math.max(above, below);
      worst = { t, value: above >= below ? max : min };
    }
  }
  return worst;
}

// Four evenly spaced labels along the bottom (few, so they fit on a phone)
export function axisTicks(fromMs, toMs, count = 4) {
  const step = (toMs - fromMs) / (count - 1);
  return Array.from({ length: count }, (_, index) => Math.round(fromMs + step * index));
}

export function formatTick(ms, rangeKey) {
  const date = new Date(ms);
  if (rangeKey === '7d') return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return date.toLocaleTimeString('en-US', CLOCK_OPTIONS);
}

export function formatTooltipTime(ms) {
  const date = new Date(ms);
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${date.toLocaleTimeString('en-US', CLOCK_OPTIONS)}`;
}

// 900 -> "15 minutes", 3600 -> "hour"
export function bucketLabel(seconds) {
  if (seconds >= 86400) return seconds === 86400 ? 'day' : `${seconds / 86400} days`;
  if (seconds >= 3600) return seconds === 3600 ? 'hour' : `${seconds / 3600} hours`;
  const minutes = seconds / 60;
  return minutes === 1 ? 'minute' : `${minutes} minutes`;
}
