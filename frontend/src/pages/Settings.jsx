import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import DeviceSelect from '../components/DeviceSelect';
import Field from '../components/Field';
import Alert from '../components/Alert';
import { api } from '../lib/api';
import { SENSORS, orderedSensorKeys, sensorInfo } from '../lib/sensors';
import { useLimits } from '../hooks/useLimits';

const PRIMARY =
  'min-h-11 rounded-lg bg-teal-700 px-4 py-3 text-base font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60';
const SECONDARY =
  'min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60';

// '' means "no limit on this side"
function parseField(text, name) {
  const trimmed = text.trim();
  if (trimmed === '') return { value: null };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { error: `The ${name} must be a number.` };
  return { value };
}

function LimitRow({ deviceCode, sensorKey, saved, onSaved, onCleared }) {
  const info = sensorInfo(sensorKey);
  const [min, setMin] = useState(saved && saved.min !== null ? String(saved.min) : '');
  const [max, setMax] = useState(saved && saved.max !== null ? String(saved.max) : '');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const path = `/api/devices/${encodeURIComponent(deviceCode)}/limits/${encodeURIComponent(sensorKey)}`;

  async function save(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    const low = parseField(min, 'minimum');
    const high = parseField(max, 'maximum');
    if (low.error || high.error) return setError(low.error || high.error);
    if (low.value === null && high.value === null) return setError('Set a minimum, a maximum, or both.');
    if (low.value !== null && high.value !== null && low.value >= high.value) {
      return setError('The minimum must be lower than the maximum.');
    }

    setBusy(true);
    try {
      const result = await api(path, { method: 'PUT', body: { min: low.value, max: high.value } });
      onSaved(sensorKey, result.limit);
      setNotice('Limits saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api(path, { method: 'DELETE' });
      onCleared(sensorKey);
      setMin('');
      setMax('');
      setNotice('Limits cleared.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const unitHint = info.unit ? `In ${info.unit}. Leave empty for no limit.` : 'Leave empty for no limit.';

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <form onSubmit={save} noValidate className="space-y-4" aria-label={`${info.label} limits`}>
        <h2 className="text-lg font-semibold text-slate-900">
          {info.label}
          {info.unit ? ` (${info.unit})` : ''}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Minimum"
            id={`${sensorKey}-min`}
            type="number"
            inputMode="decimal"
            step="any"
            hint={unitHint}
            value={min}
            onChange={(event) => setMin(event.target.value)}
          />
          <Field
            label="Maximum"
            id={`${sensorKey}-max`}
            type="number"
            inputMode="decimal"
            step="any"
            hint={unitHint}
            value={max}
            onChange={(event) => setMax(event.target.value)}
          />
        </div>
        {error && <Alert>{error}</Alert>}
        {notice && <Alert type="info">{notice}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? 'Saving...' : 'Save limits'}
          </button>
          {saved && (
            <button type="button" onClick={clear} disabled={busy} className={SECONDARY}>
              Clear limits
            </button>
          )}
        </div>
      </form>
    </li>
  );
}

function DeviceLimits({ deviceCode }) {
  const { limits: loadedLimits, loaded, error } = useLimits(deviceCode);
  const [overrides, setOverrides] = useState({}); // changes made on this page, applied on top of what was loaded
  const [reported, setReported] = useState([]);

  // Sensors the device reports, so each one gets a row even before limits exist
  useEffect(() => {
    let active = true;
    api(`/api/devices/${encodeURIComponent(deviceCode)}/latest`)
      .then((latest) => {
        if (active) setReported(Object.keys(latest.latest || {}));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [deviceCode]);

  const limits = { ...loadedLimits };
  for (const [sensor, value] of Object.entries(overrides)) {
    if (value === null) delete limits[sensor];
    else limits[sensor] = value;
  }

  const all = {};
  for (const key of [...Object.keys(SENSORS), ...reported, ...Object.keys(limits)]) all[key] = true;
  const keys = orderedSensorKeys(all);

  if (!loaded) return <p className="text-slate-500">Loading limits...</p>;

  return (
    <div className="space-y-4">
      {error && <Alert type="warning">Could not load the saved limits. {error}</Alert>}
      <ul className="space-y-4">
        {keys.map((key) => (
          <LimitRow
            key={key}
            deviceCode={deviceCode}
            sensorKey={key}
            saved={limits[key]}
            onSaved={(sensor, limit) => setOverrides((current) => ({ ...current, [sensor]: limit }))}
            onCleared={(sensor) => setOverrides((current) => ({ ...current, [sensor]: null }))}
          />
        ))}
      </ul>
    </div>
  );
}

export default function Settings() {
  const [searchParams, setSearchParams] = useSearchParams();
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

  const selected = devices && (devices.find((d) => d.deviceCode === searchParams.get('device')) || devices[0]);

  return (
    <div className="min-h-dvh bg-slate-50">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Set the safe range for each sensor. A reading outside its range turns the card red and opens an alert.
        </p>

        <div className="mt-6 space-y-6">
          {error && !devices && <Alert>{error}</Alert>}
          {!error && devices === null && <p className="text-slate-500">Loading your devices...</p>}

          {devices && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
              <h2 className="text-lg font-semibold text-slate-900">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600">Link a device to set its limits.</p>
              <Link
                to="/add-device"
                className="mx-auto mt-5 flex min-h-11 w-full items-center justify-center rounded-lg bg-teal-700 px-4 py-3 text-base font-semibold text-white hover:bg-teal-800 sm:w-auto"
              >
                Add device
              </Link>
            </div>
          )}

          {selected && (
            <>
              {devices.length > 1 && (
                <DeviceSelect
                  devices={devices}
                  value={selected.deviceCode}
                  onChange={(code) => setSearchParams({ device: code }, { replace: true })}
                />
              )}
              <DeviceLimits key={selected.deviceCode} deviceCode={selected.deviceCode} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
