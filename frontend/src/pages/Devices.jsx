import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import Icon from '../components/Icon';
import Message from '../components/Message';
import PageHeading from '../components/PageHeading';
import StatusBadge from '../components/StatusBadge';
import { CardSkeleton, Loading } from '../components/Skeleton';
import { btnPrimary } from '../components/buttons';
import { api } from '../lib/api';
import { formatStamp } from '../lib/format';
import { usePageTitle } from '../hooks/usePageTitle';

// "Last sync Dec 29 · 12:00" for a device that is online, "Last seen ..." for one that is not
function lastText(device) {
  if (!device.lastSeen) return 'No data received yet';
  return (
    <>
      {device.online ? 'Last sync' : 'Last seen'} <span className="whitespace-nowrap">{formatStamp(device.lastSeen)}</span>
    </>
  );
}

export default function Devices() {
  usePageTitle('Devices');
  const [devices, setDevices] = useState(null); // null while loading
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api('/api/devices')
      .then((list) => {
        if (active) setDevices(list);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell>
      <div className="space-y-4 sm:space-y-6">
        <PageHeading
          eyebrow="Sensor management"
          title="Devices"
          subtitle="Manage the sensors linked to your workspace."
        >
          <Link to="/add-device" className={`${btnPrimary} w-fit`}>
            Add device
          </Link>
        </PageHeading>

        {error && !devices && <Message>{error}</Message>}
        {!error && devices === null && (
          <Loading label="Loading your devices">
            <CardSkeleton lines={3} />
          </Loading>
        )}

        {devices && devices.length === 0 && (
          <div className="rounded-[20px] border border-dashed border-line bg-white p-6 text-center sm:p-10">
            <h2 className="font-display text-lg font-semibold text-ink">No device linked</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Add a device to see its readings and set its limits.</p>
          </div>
        )}

        {devices && devices.length > 0 && (
          <section aria-labelledby="devices-heading" className="rounded-[20px] border border-line bg-white p-5 sm:p-6">
            <h2 id="devices-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
              Connected devices
            </h2>
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {devices.map((device) => {
                const name = device.name || device.deviceCode;
                return (
                  <li key={device.deviceCode} className="flex items-center gap-3 py-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                      <Icon name="sensor" className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{name}</p>
                      <p className="mt-0.5 text-xs text-muted">{lastText(device)}</p>
                    </div>
                    <StatusBadge online={device.online} />
                    <Link
                      to={`/devices/${encodeURIComponent(device.deviceCode)}/settings`}
                      aria-label={`Settings for ${name}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      <Icon name="wrench" className="h-5 w-5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  );
}
