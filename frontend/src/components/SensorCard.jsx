import StatusChip from './StatusChip';
import { formatValue, sensorInfo } from '../lib/sensors';
import { STATUS, describeLimit } from '../lib/limits';
import { timeAgo } from '../lib/format';

// stale = the device is offline, so the value is the last one we received
// status = 'unset' | 'normal' | 'warning' | 'critical' (from the sensor limits)
export default function SensorCard({ sensorKey, reading, limit, status = 'unset', stale, now }) {
  const info = sensorInfo(sensorKey);
  const look = STATUS[status];
  return (
    <li className={`rounded-xl border p-4 shadow-sm ${look ? look.card : 'border-slate-200 bg-white'}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-slate-600">{info.label}</h3>
        <StatusChip status={status} />
      </div>
      <p className={`mt-2 flex items-baseline gap-1.5 ${stale ? 'text-slate-500' : 'text-slate-900'}`}>
        <span className="text-3xl font-bold sm:text-4xl">{formatValue(sensorKey, reading.value)}</span>
        {info.unit && <span className="text-base font-medium text-slate-500">{info.unit}</span>}
      </p>
      {look && limit && <p className="mt-1 text-xs text-slate-500">Limits: {describeLimit(sensorKey, limit)}</p>}
      <p className="mt-2 text-xs text-slate-500">Updated {timeAgo(reading.recordedAt, now)}</p>
    </li>
  );
}
