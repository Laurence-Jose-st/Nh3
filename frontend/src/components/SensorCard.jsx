import Icon, { sensorIconName } from './Icon';
import StatusChip from './StatusChip';
import { formatValue, sensorInfo } from '../lib/sensors';
import { STATUS, describeTarget } from '../lib/limits';
import { timeAgo } from '../lib/format';

// stale = the device is offline, so the value is the last one we received
// status = 'unset' | 'normal' | 'warning' | 'critical' (from the sensor limits)
export default function SensorCard({ sensorKey, reading, limit, status = 'unset', stale, now }) {
  const info = sensorInfo(sensorKey);
  const look = STATUS[status];
  return (
    <li className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-[10px] ${look ? look.tile : 'bg-canvas text-muted'}`}
        >
          <Icon name={sensorIconName(sensorKey)} className="h-[18px] w-[18px]" />
        </span>
        <StatusChip status={status} />
      </div>
      <h3 className="mt-4 text-sm font-medium text-muted sm:text-base">{info.label}</h3>
      <p className={`mt-1 flex items-baseline gap-1.5 ${stale ? 'text-muted' : 'text-ink'}`}>
        <span className="text-4xl font-bold tracking-tight lg:text-5xl">{formatValue(sensorKey, reading.value)}</span>
        {info.unit && <span className="text-sm font-medium text-muted sm:text-base">{info.unit}</span>}
      </p>
      <p className="mt-4 text-xs text-muted sm:text-sm">
        {limit && look ? (
          <>
            Target <span className="ml-1 font-medium text-ink">{describeTarget(sensorKey, limit)}</span>
          </>
        ) : (
          'No limits set'
        )}
      </p>
      {stale && <p className="mt-1 text-xs text-muted">Last update {timeAgo(reading.recordedAt, now)}</p>}
    </li>
  );
}
