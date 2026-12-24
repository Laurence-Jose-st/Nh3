import { formatValue, sensorInfo } from './sensors';

// A value counts as "near the limit" when it is within this fraction of the range from a limit
export const NEAR_LIMIT_FRACTION = 0.1;

export const STATUS = {
  normal: { label: 'Normal', chip: 'bg-teal-50 text-teal-800', card: 'border-teal-200 bg-white' },
  warning: { label: 'Near limit', chip: 'bg-amber-100 text-amber-900', card: 'border-amber-300 bg-amber-50' },
  critical: { label: 'Out of range', chip: 'bg-red-100 text-red-800', card: 'border-red-300 bg-red-50' },
};

// limit = { min, max } (either can be null) or undefined when nothing is set.
// Returns 'unset', 'normal', 'warning' (near a limit) or 'critical' (outside the limits).
export function sensorStatus(value, limit) {
  if (!limit || (limit.min === null && limit.max === null)) return 'unset';
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 'unset';

  if ((limit.max !== null && value > limit.max) || (limit.min !== null && value < limit.min)) return 'critical';

  const span =
    limit.min !== null && limit.max !== null ? limit.max - limit.min : Math.abs(limit.min !== null ? limit.min : limit.max);
  const margin = (span || 1) * NEAR_LIMIT_FRACTION;
  if ((limit.max !== null && value >= limit.max - margin) || (limit.min !== null && value <= limit.min + margin)) {
    return 'warning';
  }
  return 'normal';
}

// "24.0 – 30.0 °C", "max 8.50", "min 24.0 °C"
export function describeLimit(sensorKey, limit) {
  const { unit } = sensorInfo(sensorKey);
  const suffix = unit ? ` ${unit}` : '';
  const fmt = (value) => formatValue(sensorKey, value);
  if (limit.min !== null && limit.max !== null) return `${fmt(limit.min)} – ${fmt(limit.max)}${suffix}`;
  if (limit.max !== null) return `max ${fmt(limit.max)}${suffix}`;
  return `min ${fmt(limit.min)}${suffix}`;
}
