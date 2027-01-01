import { formatLimit, sensorInfo } from './sensors';

// A value counts as "near the limit" when it is within this fraction of the range from a limit
export const NEAR_LIMIT_FRACTION = 0.1;
// Past a limit by up to this fraction of the range is a Warning; further than that is Critical
export const CRITICAL_OVERSHOOT_FRACTION = 0.1;

export const STATUS = {
  normal: { label: 'Normal', chip: 'bg-ok-bg text-ok-text', dot: 'bg-ok-text', tile: 'bg-brand-soft text-brand' },
  offline: { label: 'Offline', chip: 'bg-neutral-bg text-neutral-text', dot: 'bg-neutral-text', tile: 'bg-brand-soft text-brand' },
  silent: { label: 'No new data', chip: 'bg-neutral-bg text-neutral-text', dot: 'bg-neutral-text', tile: 'bg-brand-soft text-brand' },
  warning: { label: 'Warning', chip: 'bg-warn-bg text-warn-text', dot: 'bg-warn-text', tile: 'bg-warn-bg text-warn-text' },
  critical: { label: 'Critical', chip: 'bg-crit-bg text-crit-text', dot: 'bg-crit-text', tile: 'bg-crit-bg text-crit-text' },
};

// The size of the safe range. With only one limit, its own size is used so the percentages still work.
function rangeSpan(limit) {
  const span =
    limit.min !== null && limit.max !== null ? limit.max - limit.min : Math.abs(limit.min !== null ? limit.min : limit.max);
  return span || 1;
}

// Computers calculate decimals with a tiny error: 30.6 - 30 gives 0.6000000000000014. Rounding removes it, so a value
// exactly on a boundary gets the same status here as in the database, which calculates exactly.
const exact = (number) => Number(number.toFixed(9));

// The same rule is in the backend, in HISTORY_CTE (db.js) and SEVERITY_SQL (limits.js).
// limit = { min, max } (either can be null) or undefined when nothing is set.
// Returns 'unset', 'normal', 'warning' or 'critical':
//   warning  = near a limit, or past it by up to 10% of the range
//   critical = past a limit by more than 10% of the range
export function sensorStatus(value, limit) {
  if (!limit || (limit.min === null && limit.max === null)) return 'unset';
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 'unset';

  const span = rangeSpan(limit);
  const past = Math.max(
    limit.max !== null ? value - limit.max : -Infinity,
    limit.min !== null ? limit.min - value : -Infinity
  );
  if (past > 0) return exact(past - span * CRITICAL_OVERSHOOT_FRACTION) > 0 ? 'critical' : 'warning';
  return exact(past + span * NEAR_LIMIT_FRACTION) >= 0 ? 'warning' : 'normal';
}

// "24.0 – 30.0 °C", "max 8.50", "min 24.0 °C"
export function describeLimit(sensorKey, limit) {
  const { unit } = sensorInfo(sensorKey);
  const suffix = unit ? ` ${unit}` : '';
  const fmt = (value) => formatLimit(sensorKey, value);
  if (limit.min !== null && limit.max !== null) return `${fmt(limit.min)} – ${fmt(limit.max)}${suffix}`;
  if (limit.max !== null) return `max ${fmt(limit.max)}${suffix}`;
  return `min ${fmt(limit.min)}${suffix}`;
}

// "18–28 °C", "Max 8.50", "Min 24.0 °C" (the Target line on a sensor card)
export function describeTarget(sensorKey, limit) {
  const { unit } = sensorInfo(sensorKey);
  const suffix = unit ? ` ${unit}` : '';
  const fmt = (value) => formatLimit(sensorKey, value);
  if (limit.min !== null && limit.max !== null) return `${fmt(limit.min)}–${fmt(limit.max)}${suffix}`;
  if (limit.max !== null) return `Max ${fmt(limit.max)}${suffix}`;
  return `Min ${fmt(limit.min)}${suffix}`;
}
