import Icon from './Icon';
import StatusBadge from './StatusBadge';
import { formatWhen } from '../lib/format';

// The code is the title when the device has no name, so only repeat it under a name
function subtitle(device) {
  return [device.name ? device.deviceCode : null, device.location].filter(Boolean).join(' · ');
}

export default function DeviceCard({ device, online, lastSeen, now }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-brand-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand">
          <Icon name="device" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-ink sm:text-lg">{device.name || device.deviceCode}</h2>
          {subtitle(device) && <p className="truncate text-sm text-muted">{subtitle(device)}</p>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 sm:justify-end sm:gap-4">
        <StatusBadge online={online} />
        <p className="text-sm text-muted">{lastSeen ? `Last seen ${formatWhen(lastSeen, now)}` : 'No data received yet'}</p>
      </div>
    </div>
  );
}
