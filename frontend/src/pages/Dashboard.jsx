import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import StatusBadge from '../components/StatusBadge';
import SensorCard from '../components/SensorCard';
import DeviceSelect from '../components/DeviceSelect';
import TrendChart from '../components/TrendChart';
import AlertsPanel from '../components/AlertsPanel';
import Alert from '../components/Alert';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import { orderedSensorKeys } from '../lib/sensors';
import { sensorStatus } from '../lib/limits';
import { useDeviceLatest } from '../hooks/useDeviceLatest';
import { useNow } from '../hooks/useNow';
import { useLimits } from '../hooks/useLimits';
import { useAlerts } from '../hooks/useAlerts';

const BUTTON =
  'flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 py-3 text-base font-semibold text-white hover:bg-teal-800';

// The code is the title when the device has no name, so only repeat it under a name
function subtitle(device) {
  return [device.name ? device.deviceCode : null, device.location].filter(Boolean).join(' · ');
}

// Live view of one device. The page remounts it (key) when another device is picked.
function DeviceView({ device }) {
  const { data, error } = useDeviceLatest(device.deviceCode);
  const { limits } = useLimits(device.deviceCode, 30000); // so limits changed in Settings show up here
  const { data: alertData, error: alertError } = useAlerts(device.deviceCode);
  const now = useNow(10000);
  const hasLimits = Object.keys(limits).length > 0;

  // The latest call is fresher than the device list, so prefer it for the status
  const online = data ? data.online : device.online;
  const lastSeen = data ? data.lastSeen : device.lastSeen;
  const keys = data ? orderedSensorKeys(data.latest) : [];

  return (
    <section aria-label={`Device ${device.deviceCode}`} className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">{device.name || device.deviceCode}</h2>
            {subtitle(device) && <p className="truncate text-sm text-slate-500">{subtitle(device)}</p>}
          </div>
          <StatusBadge online={online} />
        </div>
        <p className="mt-3 text-sm text-slate-600">
          {lastSeen ? `Last seen ${timeAgo(lastSeen, now)}` : 'No data received yet'}
        </p>
        <Link
          to={`/history?device=${encodeURIComponent(device.deviceCode)}`}
          className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-teal-700 hover:underline"
        >
          View history
        </Link>
      </div>

      {error && !data && <Alert>{error}</Alert>}
      {error && data && <Alert type="warning">Cannot reach the server. Showing the last values received. Retrying...</Alert>}
      {!error && !data && <p className="text-slate-500">Loading readings...</p>}

      {data && keys.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <h3 className="font-semibold text-slate-900">Waiting for the first reading</h3>
          <p className="mt-1 text-sm text-slate-600">Values appear here as soon as the device sends data.</p>
        </div>
      )}

      {data && keys.length > 0 && (
        <>
          {!online && <Alert type="warning">This device is offline. Showing the last known values.</Alert>}
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
          <AlertsPanel deviceCode={device.deviceCode} data={alertData} error={alertError} hasLimits={hasLimits} now={now} />
          <TrendChart deviceCode={device.deviceCode} sensorKeys={keys} />
        </>
      )}
    </section>
  );
}

export default function Dashboard() {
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
    <div className="min-h-dvh bg-slate-50">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Dashboard</h1>
          {devices && devices.length > 0 && (
            <Link to="/add-device" className={BUTTON}>
              Add device
            </Link>
          )}
        </div>

        <div className="mt-6 space-y-4">
          {error && !devices && <Alert>{error}</Alert>}
          {!error && devices === null && <p className="text-slate-500">Loading your devices...</p>}

          {devices && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
              <h2 className="text-lg font-semibold text-slate-900">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600">
                Link your device with its code to see its readings here.
              </p>
              <Link to="/add-device" className={`${BUTTON} mx-auto mt-5 w-full sm:w-auto`}>
                Add device
              </Link>
            </div>
          )}

          {selected && (
            <>
              {devices.length > 1 && (
                <DeviceSelect devices={devices} value={selected.deviceCode} onChange={setSelectedCode} />
              )}
              <DeviceView key={selected.deviceCode} device={selected} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
