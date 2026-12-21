import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import StatusBadge from '../components/StatusBadge';
import Alert from '../components/Alert';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';

const BUTTON =
  'flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 py-3 text-base font-semibold text-white hover:bg-teal-800';

// The code is the title when the device has no name, so only repeat it under a name
function subtitle(device) {
  return [device.name ? device.deviceCode : null, device.location].filter(Boolean).join(' · ');
}

function DeviceCard({ device }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-slate-900">{device.name || device.deviceCode}</h2>
          {subtitle(device) && <p className="truncate text-sm text-slate-500">{subtitle(device)}</p>}
        </div>
        <StatusBadge online={device.online} />
      </div>
      <p className="mt-3 text-sm text-slate-600">
        {device.lastSeen ? `Last seen ${timeAgo(device.lastSeen)}` : 'No data received yet'}
      </p>
    </li>
  );
}

// Sensor cards and charts come with US-04 to US-06; this page lists the user's devices and their status.
export default function Dashboard() {
  const [devices, setDevices] = useState(null); // null while loading
  const [error, setError] = useState('');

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
    const timer = setInterval(load, 30000); // keep the online status fresh
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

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

        <div className="mt-6">
          {error && !devices && <Alert>{error}</Alert>}
          {!error && devices === null && <p className="text-slate-500">Loading your devices...</p>}

          {devices && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
              <h2 className="text-lg font-semibold text-slate-900">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600">
                Link your device with its code to see its status here.
              </p>
              <Link to="/add-device" className={`${BUTTON} mx-auto mt-5 w-full sm:w-auto`}>
                Add device
              </Link>
            </div>
          )}

          {devices && devices.length > 0 && (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {devices.map((device) => (
                <DeviceCard key={device.deviceCode} device={device} />
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}
