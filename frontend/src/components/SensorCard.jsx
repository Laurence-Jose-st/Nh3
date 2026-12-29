import Icon, { sensorIconName } from './Icon';
import StatusChip from './StatusChip';
import { formatValue, sensorInfo } from '../lib/sensors';
import { STATUS, describeTarget } from '../lib/limits';

// stale = the device is offline, so the value is the last one we received and the chip says Offline
// status = 'unset' | 'normal' | 'warning' | 'critical' (from the sensor limits)
export default function SensorCard({ sensorKey, reading, limit, status = 'unset', stale }) {
  const info = sensorInfo(sensorKey);
  const shown = stale ? 'offline' : status;
  const look = STATUS[shown];
  return (
    <li className="rounded-[20px] border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${look ? look.tile : 'bg-brand-soft text-brand'}`}
        >
          <Icon name={sensorIconName(sensorKey)} className="h-5 w-5" />
        </span>
        <StatusChip status={shown} />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink">{info.label}</h3>
      <p className="mt-1 flex items-baseline gap-1.5 text-ink">
        <span className="font-display text-[30px] font-semibold leading-tight sm:text-4xl">
          {formatValue(sensorKey, reading.value)}
        </span>
        {info.unit && <span className="text-xs font-semibold text-muted">{info.unit}</span>}
      </p>
      <p className="mt-3 text-xs text-muted">
        {limit && (limit.min !== null || limit.max !== null) ? (
          <>Range: {describeTarget(sensorKey, limit)}</>
        ) : (
          'No limits set'
        )}
      </p>
    </li>
  );
}
