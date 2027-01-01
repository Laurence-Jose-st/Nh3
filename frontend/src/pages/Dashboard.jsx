import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import StatusBadge from '../components/StatusBadge';
import PageHeading from '../components/PageHeading';
import SensorCard from '../components/SensorCard';
import TrendChart from '../components/TrendChart';
import AlertsPanel from '../components/AlertsPanel';
import { useTour } from '../components/TourProvider';
import Message from '../components/Message';
import { btnPrimary } from '../components/buttons';
import { CardSkeleton, Loading, ReadingsSkeleton } from '../components/Skeleton';
import { api } from '../lib/api';
import { formatClock, formatStamp, formatWhen } from '../lib/format';
import { orderedSensorKeys } from '../lib/sensors';
import { sensorStatus } from '../lib/limits';
import { useAuth } from '../auth/useAuth';
import { useDeviceLatest } from '../hooks/useDeviceLatest';
import { useNow } from '../hooks/useNow';
import { useLimits } from '../hooks/useLimits';
import { useAlerts } from '../hooks/useAlerts';
import { usePageTitle } from '../hooks/usePageTitle';

// Online/Offline pill and the time next to it. While the first readings load it says "Refreshing...".
function StatusRow({ online, lastSeen, updatedAt, error, loading }) {
  let note = null;
  if (error) {
    note = (
      <span className="inline-flex h-[26px] items-center rounded-full bg-warn-bg px-3 text-[13px] font-semibold text-warn-text">
        Reconnecting...
      </span>
    );
  } else if (loading) {
    note = <span className="text-[13px] text-muted">Refreshing...</span>;
  } else if (!online && lastSeen) {
    note = <span className="text-[13px] text-muted">{formatStamp(lastSeen)}</span>;
  } else if (updatedAt) {
    note = <span className="text-[13px] text-muted">Updated {formatClock(updatedAt)}</span>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge online={online} />
      {note}
    </div>
  );
}

// Live view of one device. The page remounts it (key) when another device is picked.
function DeviceView({ device }) {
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
    <section aria-label={`Device ${device.deviceCode}`} className="space-y-4 sm:space-y-6">
      <PageHeading subtitle={`${device.name || device.deviceCode} · latest water readings`}>
        <StatusRow
          online={online}
          lastSeen={lastSeen}
          updatedAt={updatedAt}
          error={Boolean(error)}
          loading={!data && !error}
        />
      </PageHeading>

      {error && !data && <Message>{error}</Message>}
      {error && data && <Message type="warning">Cannot reach the server. Showing the last values received. Retrying...</Message>}
      {!error && !data && <ReadingsSkeleton />}

      {data && keys.length === 0 && (
        <div data-tour="readings" className="rounded-[20px] border border-dashed border-line bg-white p-6 text-center">
          <h3 className="font-semibold text-ink">Waiting for the first reading</h3>
          <p className="mt-1 text-sm text-muted">Values appear here as soon as the device sends data.</p>
        </div>
      )}

      {data && keys.length > 0 && (
        <>
          {!online && (
            <Message type="neutral" title="Device offline">
              {lastSeen ? `Last seen ${formatWhen(lastSeen, now)}. ` : ''}Readings below are saved values, not live
              measurements.
            </Message>
          )}
          {/* One grid, reordered with "order": on a phone an open alert comes first;
              from xl up it is the readings, then the chart next to the alerts. */}
          <div className="grid gap-4 sm:gap-[18px] xl:grid-cols-5">
            <section aria-labelledby="readings-heading" className="order-2 xl:order-1 xl:col-span-5">
              <h2 id="readings-heading" className="sr-only">
                Current readings, {keys.length} sensor{keys.length === 1 ? '' : 's'}
              </h2>
              <ul
                data-tour="readings"
                className={`grid grid-cols-2 gap-3 lg:grid-cols-3 ${keys.length === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-5'}`}
              >
                {keys.map((key) => (
                  <SensorCard
                    key={key}
                    sensorKey={key}
                    reading={data.latest[key]}
                    limit={limits[key]}
                    status={sensorStatus(data.latest[key].value, limits[key])}
                    offline={!online}
                    now={now}
                  />
                ))}
              </ul>
            </section>

            <TrendChart
              deviceCode={device.deviceCode}
              sensorKeys={keys}
              limits={limits}
              className="order-3 xl:order-2 xl:col-span-3"
            />
            <AlertsPanel
              deviceCode={device.deviceCode}
              data={alertData}
              error={alertError}
              hasLimits={hasLimits}
              limits={limits}
              now={now}
              className={`${hasOpenAlert ? 'order-1' : 'order-4'} self-start xl:order-3 xl:col-span-2`}
            />
          </div>
        </>
      )}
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

  const { user } = useAuth();
  // The first-visit tour waits until the device list is loaded, so its targets exist; admins skip it
  const showTour = Boolean(user) && user.role !== 'admin' && !user.onboardingHidden && devices !== null;
  const { autoStart } = useTour();
  useEffect(() => {
    if (showTour) autoStart();
  }, [showTour, autoStart]);

  return (
    <AppShell devices={devices || undefined} selectedCode={selected ? selected.deviceCode : ''} onSelectDevice={setSelectedCode}>
          {selected ? (
        <DeviceView key={selected.deviceCode} device={selected} />
      ) : (
        <div className="space-y-6">
          <PageHeading subtitle="Latest water readings." />
          {error && !devices && <Message>{error}</Message>}
          {!error && devices === null && <Loading label="Loading your devices"><CardSkeleton lines={2} /></Loading>}
          {devices && devices.length === 0 && (
            <div data-tour="readings" className="rounded-[20px] border border-dashed border-line bg-white p-6 text-center sm:p-10">
              <h2 className="font-display text-lg font-semibold text-ink">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
                Link your device with its code to see its readings here.
              </p>
              <Link to="/add-device" className={`${btnPrimary} mx-auto mt-5 w-full sm:w-auto`}>
                Add device
              </Link>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
