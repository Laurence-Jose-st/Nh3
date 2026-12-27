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

export function formatValue(key, value) {
  return Number(value).toFixed(sensorInfo(key).decimals);
}
