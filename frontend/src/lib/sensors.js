// How each sensor is shown. Add a line here when the real device reports a new sensor.
// Sensors that are not listed still appear, using their field name and two decimals.
export const SENSORS = {
  temp: { label: 'Temperature', unit: '°C', decimals: 1 },
  humidity: { label: 'Humidity', unit: '%', decimals: 0 },
  ph: { label: 'pH', unit: '', decimals: 2 },
  ammonia: { label: 'Ammonia (NH3)', unit: 'mg/L', decimals: 2 },
  chlorine: { label: 'Chlorine', unit: 'mg/L', decimals: 2 },
};

export function sensorInfo(key) {
  return SENSORS[key] || { label: key, unit: '', decimals: 2 };
}

// Known sensors first (in the order above), then any others alphabetically
export function orderedSensorKeys(latest) {
  const keys = Object.keys(latest || {});
  const known = Object.keys(SENSORS).filter((key) => keys.includes(key));
  const others = keys.filter((key) => !(key in SENSORS)).sort();
  return [...known, ...others];
}

const MAX_DECIMALS = 10;

// Rounds to the usual decimals of the sensor, or to as many more as it takes until isRight(rounded) is true
function round(key, value, isRight) {
  const number = Number(value);
  let decimals = sensorInfo(key).decimals;
  while (decimals < MAX_DECIMALS && !isRight(Number(number.toFixed(decimals)), number)) decimals += 1;
  return number.toFixed(decimals).replace(/^-(?=[0.]*$)/, ''); // "0.0", not "-0.0"
}

// A reading. With its limit ({ min, max }, either can be null), it gets more decimals when rounding would hide that it
// is past the limit: 30.04 with a limit of 30 is shown as "30.04", not "30.0".
export function formatValue(key, value, limit) {
  const max = limit?.max ?? Infinity;
  const min = limit?.min ?? -Infinity;
  return round(key, value, (rounded, exact) => rounded > max === exact > max && rounded < min === exact < min);
}

// A limit, with all the decimals it was set with
export function formatLimit(key, value) {
  return round(key, value, (rounded, exact) => rounded === exact);
}

// The limit that an alert is about, as { min, max }
export function alertLimit(alert) {
  return alert.direction === 'high' ? { min: null, max: alert.limit } : { min: alert.limit, max: null };
}
