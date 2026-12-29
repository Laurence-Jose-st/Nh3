import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Field from '../components/Field';
import Message from '../components/Message';
import { CardSkeleton, FieldRowsSkeleton, Loading } from '../components/Skeleton';
import Icon, { sensorIconName } from '../components/Icon';
import PageHeading from '../components/PageHeading';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../auth/useAuth';
import { api } from '../lib/api';
import { formatWhen } from '../lib/format';
import { SENSORS, orderedSensorKeys, sensorInfo } from '../lib/sensors';
import { useLimits } from '../hooks/useLimits';
import { usePageTitle } from '../hooks/usePageTitle';

const CARD = 'rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6';

// '' means "no limit on this side"
function parseField(text, name) {
  const trimmed = text.trim();
  if (trimmed === '') return { value: null };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { error: `The ${name} must be a number.` };
  return { value };
}

const asText = (value) => (value === null || value === undefined ? '' : String(value));

// What one row asks for: nothing, "remove the limit", or "save this range"
function plan(sensorKey, fields, saved) {
  const low = parseField(fields.min, 'minimum');
  const high = parseField(fields.max, 'maximum');
  if (low.error || high.error) return { error: low.error || high.error };
  if (low.value === null && high.value === null) return { action: saved ? 'clear' : 'none' };
  if (low.value !== null && high.value !== null && low.value >= high.value) {
    return { error: 'The minimum must be lower than the maximum.' };
  }
  if (saved && saved.min === low.value && saved.max === high.value) return { action: 'none' };
  return { action: 'save', min: low.value, max: high.value };
}

function ThresholdsCard({ device, deviceCode }) {
  const { limits: loadedLimits, loaded, error: loadError } = useLimits(deviceCode);
  const [overrides, setOverrides] = useState({}); // changes saved on this page, applied on top of what was loaded
  const [reported, setReported] = useState([]);
  const [fields, setFields] = useState({}); // sensor -> { min, max } as typed
  const [rowErrors, setRowErrors] = useState({});
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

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

  // A row shows what the user typed, or else the saved limit
  const valueOf = (key, side) => (fields[key] && side in fields[key] ? fields[key][side] : asText(limits[key] && limits[key][side]));
  const setValue = (key, side, text) => {
    setMessage(null);
    setRowErrors((current) => ({ ...current, [key]: '' }));
    setFields((current) => ({ ...current, [key]: { min: valueOf(key, 'min'), max: valueOf(key, 'max'), [side]: text } }));
  };

  async function saveAll(event) {
    event.preventDefault();
    setMessage(null);

    // Check every row first, so nothing is sent while something is wrong
    const plans = {};
    const errors = {};
    for (const key of keys) {
      const result = plan(key, { min: valueOf(key, 'min'), max: valueOf(key, 'max') }, limits[key]);
      if (result.error) errors[key] = result.error;
      else plans[key] = result;
    }
    setRowErrors(errors);
    if (Object.keys(errors).length > 0) {
      return setMessage({ type: 'error', text: 'Fix the rows marked below, then save again.' });
    }
    const todo = keys.filter((key) => plans[key].action !== 'none');
    if (todo.length === 0) return setMessage({ type: 'info', text: 'No changes to save.' });

    setBusy(true);
    const path = (key) => `/api/devices/${encodeURIComponent(deviceCode)}/limits/${encodeURIComponent(key)}`;
    const results = await Promise.allSettled(
      todo.map((key) =>
        plans[key].action === 'clear'
          ? api(path(key), { method: 'DELETE' }).then(() => ({ key, limit: null }))
          : api(path(key), { method: 'PUT', body: { min: plans[key].min, max: plans[key].max } }).then((r) => ({ key, limit: r.limit }))
      )
    );
    setBusy(false);

    const failed = {};
    const done = {};
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') done[result.value.key] = result.value.limit;
      else failed[todo[index]] = result.reason && result.reason.message ? result.reason.message : 'Could not save.';
    });
    setOverrides((current) => ({ ...current, ...done }));
    // Saved rows go back to showing the saved value
    setFields((current) => {
      const next = { ...current };
      for (const key of Object.keys(done)) delete next[key];
      return next;
    });
    setRowErrors(failed);
    if (Object.keys(failed).length === 0) setMessage({ type: 'success', text: 'Thresholds saved.' });
    else setMessage({ type: 'error', text: `${Object.keys(failed).length} of ${todo.length} could not be saved. The others were saved.` });
  }

  return (
    <section aria-labelledby="thresholds-heading" className={CARD}>
      <h2 id="thresholds-heading" className="text-xl font-bold text-ink">
        Sensor thresholds
      </h2>
      <p className="mt-1 text-sm text-muted">Set the acceptable range for each sensor on {device.name || deviceCode}.</p>

      {!loaded ? (
        <FieldRowsSkeleton />
      ) : (
        <form onSubmit={saveAll} noValidate className="mt-5">
          {loadError && (
            <div className="mb-4">
              <Message type="warning">Could not load the saved limits. {loadError}</Message>
            </div>
          )}

          {/* Column titles on large screens; on a phone each field shows its own label */}
          <div aria-hidden="true" className="hidden rounded-lg bg-canvas px-4 py-3 text-sm font-semibold text-muted lg:grid lg:grid-cols-[minmax(0,1.2fr)_1fr_1fr] lg:gap-4">
            <span>Sensor</span>
            <span>Minimum</span>
            <span>Maximum</span>
          </div>

          <ul className="divide-y divide-line lg:divide-y-0">
            {keys.map((key) => {
              const info = sensorInfo(key);
              const rowError = rowErrors[key];
              const name = `${info.label}${info.unit ? ` (${info.unit})` : ''}`;
              return (
                <li key={key} className="py-4 lg:px-4 lg:py-2">
                  <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_1fr_1fr] lg:items-center lg:gap-4">
                    <p className="flex items-center gap-3 font-semibold text-ink">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-soft text-brand-ink">
                        <Icon name={sensorIconName(key)} className="h-[18px] w-[18px]" />
                      </span>
                      {name}
                    </p>
                    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 lg:col-span-2 lg:mt-0 lg:gap-4">
                      <Field
                        label="Minimum"
                        labelClass="lg:sr-only"
                        inputClass="lg:mt-0"
                        aria-label={`${name} minimum`}
                        id={`${key}-min`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        value={valueOf(key, 'min')}
                        invalid={Boolean(rowError)}
                        describedBy={rowError ? `${key}-error` : undefined}
                        onChange={(event) => setValue(key, 'min', event.target.value)}
                      />
                      <Field
                        label="Maximum"
                        labelClass="lg:sr-only"
                        inputClass="lg:mt-0"
                        aria-label={`${name} maximum`}
                        id={`${key}-max`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        value={valueOf(key, 'max')}
                        invalid={Boolean(rowError)}
                        describedBy={rowError ? `${key}-error` : undefined}
                        onChange={(event) => setValue(key, 'max', event.target.value)}
                      />
                    </div>
                  </div>
                  {rowError && (
                    <p id={`${key}-error`} role="alert" className="mt-2 text-sm font-medium text-danger-title">
                      {rowError}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted">Leave both fields of a sensor empty to remove its limits. A single side is fine.</p>

          {message && (
            <div className="mt-4">
              <Message type={message.type}>{message.text}</Message>
            </div>
          )}

          <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">Applies to {deviceCode}</p>
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[46px] items-center justify-center rounded-[9px] bg-brand px-5 py-3 text-base font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save thresholds'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function DevicesCard({ devices, selectedCode, onSelect }) {
  const now = Date.now();
  return (
    <section aria-labelledby="devices-heading" className={CARD}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="devices-heading" className="text-xl font-bold text-ink">
          Devices
        </h2>
        <Link
          to="/add-device"
          className="flex min-h-11 items-center rounded-lg bg-brand-soft px-4 text-sm font-semibold text-brand-ink hover:bg-brand-soft/70 focus-visible:outline-2 focus-visible:outline-brand"
        >
          Add device
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted">View connection status. Choose a device to set its thresholds.</p>

      <ul className="mt-4 space-y-3">
        {devices.map((device) => {
          const selected = device.deviceCode === selectedCode;
          return (
            <li key={device.deviceCode}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(device.deviceCode)}
                className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-brand ${
                  selected ? 'border-brand bg-brand-soft/50' : 'border-line bg-white hover:bg-canvas'
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink">
                  <Icon name="device" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{device.name || device.deviceCode}</span>
                  <span className="block truncate text-sm text-muted">
                    {[device.name ? device.deviceCode : null, device.location].filter(Boolean).join(' · ') || 'No location'}
                  </span>
                  <span className="block text-xs text-muted">
                    {device.lastSeen ? `Last seen ${formatWhen(device.lastSeen, now)}` : 'No data received yet'}
                  </span>
                </span>
                <StatusBadge online={device.online} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// The email feature is planned for later, so the switch is shown switched off and cannot be used.
function NotificationsCard() {
  return (
    <section aria-labelledby="notifications-heading" className={CARD}>
      <h2 id="notifications-heading" className="text-xl font-bold text-ink">
        Notifications
      </h2>
      <p className="mt-1 text-sm text-muted">Choose how this workspace receives sensor alerts.</p>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
        <div>
          <p id="email-alerts-label" className="font-semibold text-ink">
            Email alerts <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-muted">Coming soon</span>
          </p>
          <p className="text-sm text-muted">Send an email when a sensor goes out of range.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked="false"
          aria-labelledby="email-alerts-label"
          disabled
          className="relative h-7 w-12 shrink-0 cursor-not-allowed rounded-full bg-line opacity-70"
        >
          <span className="absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow" />
        </button>
      </div>
    </section>
  );
}

export default function Settings() {
  usePageTitle('Settings');
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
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
    <div className="min-h-dvh bg-canvas">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <PageHeading
          eyebrow={isAdmin ? 'Administration / Workspace' : 'Account / Workspace'}
          title="Settings"
          subtitle="Manage device connections, thresholds, and notifications."
        >
          {isAdmin && (
            <span className="inline-flex w-fit items-center rounded-full bg-brand-soft px-3 py-1.5 text-sm font-semibold text-brand-ink">
              Admin access
            </span>
          )}
        </PageHeading>

        <div className="mt-6 space-y-6">
          {error && !devices && <Message>{error}</Message>}
          {!error && devices === null && (
            <Loading label="Loading your devices" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <CardSkeleton lines={4} />
              <CardSkeleton lines={2} />
            </Loading>
          )}

          {devices && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line bg-white p-6 text-center sm:p-10">
              <h2 className="text-lg font-semibold text-ink">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Link a device to set its limits.</p>
              <Link
                to="/add-device"
                className="mx-auto mt-5 flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white hover:bg-brand-dark sm:w-auto"
              >
                Add device
              </Link>
            </div>
          )}

          {selected && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
              <ThresholdsCard key={selected.deviceCode} device={selected} deviceCode={selected.deviceCode} />
              <div className="min-w-0 space-y-6">
                <DevicesCard
                  devices={devices}
                  selectedCode={selected.deviceCode}
                  onSelect={(code) => setSearchParams({ device: code }, { replace: true })}
                />
                <NotificationsCard />
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
