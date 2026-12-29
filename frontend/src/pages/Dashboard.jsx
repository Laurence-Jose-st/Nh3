import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import DeviceCard from '../components/DeviceCard';
import PageHeading from '../components/PageHeading';
import SensorCard from '../components/SensorCard';
import DeviceSelect from '../components/DeviceSelect';
import TrendChart from '../components/TrendChart';
import AlertsPanel from '../components/AlertsPanel';
import Message from '../components/Message';
import { CardSkeleton, Loading, ReadingsSkeleton } from '../components/Skeleton';
import { api } from '../lib/api';
import { formatClock } from '../lib/format';
import { orderedSensorKeys } from '../lib/sensors';
import { sensorStatus } from '../lib/limits';
import { useDeviceLatest } from '../hooks/useDeviceLatest';
import { useNow } from '../hooks/useNow';
import { useLimits } from '../hooks/useLimits';
import { useAlerts } from '../hooks/useAlerts';
import { usePageTitle } from '../hooks/usePageTitle';

const BUTTON =
  'flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white hover:bg-brand-dark';

// "Live · Updated 10:42", or a warning when the last refresh failed
function LivePill({ updatedAt, error }) {
  if (error) {
    return (
      <span className="inline-flex w-fit items-center gap-2 rounded-full bg-warn-bg px-3 py-1.5 text-sm font-semibold text-warn-text">
        <span className="h-2 w-2 rounded-full bg-warn-text" aria-hidden="true" />
        Reconnecting...
      </span>
    );
  }
  if (!updatedAt) return null;
  return (
    <span className="inline-flex w-fit items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-sm font-semibold text-brand-ink">
      <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
      Live · Updated {formatClock(updatedAt)}
    </span>
  );
}

// Live view of one device. The page remounts it (key) when another device is picked.
// picker = the device selector (only when the user has more than one device).
function DeviceView({ device, picker }) {
  const { data, error, updatedAt } = useDeviceLatest(device.deviceCode);
  const { limits } = useLimits(device.deviceCode, 30000); // so limits changed in Settings show up here
  const { data: alertData, error: alertError } = useAlerts(device.deviceCode);
  const now = useNow(10000);
  const hasLimits = Object.keys(limits).length > 0;

  // The latest call is fresher than the device list, so prefer it for the status
  const online = data ? data.online : device.online;
  const lastSeen = data ? data.lastSeen : device.lastSeen;
  const keys = data ? orderedSensorKeys(data.latest) : [];
  const hasOpenAlert = Boolean(alertData) && alertData.openCount > 0;

  return (
    <section aria-label={`Device ${device.deviceCode}`} className="space-y-6">
      <PageHeading>
        <LivePill updatedAt={updatedAt} error={Boolean(error)} />
      </PageHeading>

      {picker}
      <DeviceCard device={device} online={online} lastSeen={lastSeen} now={now} />

      {error && !data && <Message>{error}</Message>}
      {error && data && <Message type="warning">Cannot reach the server. Showing the last values received. Retrying...</Message>}
      {!error && !data && <ReadingsSkeleton />}

      {data && keys.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line bg-white p-6 text-center">
          <h3 className="font-semibold text-ink">Waiting for the first reading</h3>
          <p className="mt-1 text-sm text-muted">Values appear here as soon as the device sends data.</p>
        </div>
      )}

      {data && keys.length > 0 && (
        <>
          {!online && <Message type="warning">This device is offline. Showing the last known values.</Message>}
          {/* One grid, reordered with "order": on a phone an open alert comes first;
              from lg up it is readings, then the chart next to the alerts. */}
          <div className="grid gap-6 lg:grid-cols-3">
            <section aria-labelledby="readings-heading" className="order-2 lg:order-1 lg:col-span-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="readings-heading" className="text-xl font-bold text-ink">
                  Current readings
                </h2>
                <p className="text-sm text-muted">
                  {keys.length} sensor{keys.length === 1 ? '' : 's'}
                </p>
              </div>
              <ul className={`mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 ${keys.length === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-5'}`}>
                {keys.map((key) => (
                  <SensorCard
                    key={key}
                    sensorKey={key}
                    reading={data.latest[key]}
                    limit={limits[key]}
                    status={sensorStatus(data.latest[key].value, limits[key])}
                    stale={!online}
                    now={now}
                  />
                ))}
              </ul>
            </section>

            <TrendChart
              deviceCode={device.deviceCode}
              sensorKeys={keys}
              limits={limits}
              className="order-3 lg:order-2 lg:col-span-2"
            />
            <AlertsPanel
              deviceCode={device.deviceCode}
              data={alertData}
              error={alertError}
              hasLimits={hasLimits}
              limits={limits}
              now={now}
              className={`${hasOpenAlert ? 'order-1' : 'order-4'} self-start lg:order-3`}
            />
          </div>
        </>
      )}

      <footer className="flex flex-col gap-1 pt-2 text-sm text-muted sm:flex-row sm:justify-between">
        <p>
          {device.name ? `${device.name} · ` : ''}
          {device.deviceCode}
        </p>
        <p>Times in your local time</p>
      </footer>
    </section>
  );
}

export default function Dashboard() {
  usePageTitle('Dashboard');
  const [devices, setDevices] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [selectedCode, setSelectedCode] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api('/api/devices');
        if (active) {
          setDevices(data);
          setError('');
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    load();
    const timer = setInterval(load, 30000); // picks up new, linked or unlinked devices
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Fall back to the first device if nothing is picked or the picked one is gone (unlinked)
  const selected = devices && (devices.find((d) => d.deviceCode === selectedCode) || devices[0]);

  return (
    <div className="min-h-dvh bg-canvas">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {selected ? (
          <DeviceView
            key={selected.deviceCode}
            device={selected}
            picker={
              devices.length > 1 && (
                <DeviceSelect devices={devices} value={selected.deviceCode} onChange={setSelectedCode} />
              )
            }
          />
        ) : (
          <div className="space-y-6">
            <PageHeading />
            {error && !devices && <Message>{error}</Message>}
            {!error && devices === null && <Loading label="Loading your devices"><CardSkeleton lines={2} /></Loading>}
            {devices && devices.length === 0 && (
              <div className="rounded-2xl border border-dashed border-line bg-white p-6 text-center sm:p-10">
                <h2 className="text-lg font-semibold text-ink">No device linked</h2>
                <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
                  Link your device with its code to see its readings here.
                </p>
                <Link to="/add-device" className={`${BUTTON} mx-auto mt-5 w-full sm:w-auto`}>
                  Add device
                </Link>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
