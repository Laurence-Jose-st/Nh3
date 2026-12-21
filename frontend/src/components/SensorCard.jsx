import { formatValue, sensorInfo } from '../lib/sensors';
import { timeAgo } from '../lib/format';

// stale = the device is offline, so the value is the last one we received
export default function SensorCard({ sensorKey, reading, stale, now }) {
  const info = sensorInfo(sensorKey);
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-medium text-slate-600">{info.label}</h3>
      <p className={`mt-2 flex items-baseline gap-1.5 ${stale ? 'text-slate-500' : 'text-slate-900'}`}>
        <span className="text-3xl font-bold sm:text-4xl">{formatValue(sensorKey, reading.value)}</span>
        {info.unit && <span className="text-base font-medium text-slate-500">{info.unit}</span>}
      </p>
      <p className="mt-2 text-xs text-slate-500">Updated {timeAgo(reading.recordedAt, now)}</p>
    </li>
  );
}
