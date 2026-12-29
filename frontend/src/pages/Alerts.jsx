import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppShell from '../components/AppShell';
import FilterMenu from '../components/FilterMenu';
import Icon, { sensorIconName } from '../components/Icon';
import Message from '../components/Message';
import PageHeading from '../components/PageHeading';
import { AlertsSkeleton, CardSkeleton, Loading } from '../components/Skeleton';
import StatusChip from '../components/StatusChip';
import { btnPrimary } from '../components/buttons';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { formatValue, sensorInfo } from '../lib/sensors';
import { useAlertsPage } from '../hooks/useAlertsPage';
import { usePageTitle } from '../hooks/usePageTitle';

const LEVELS = [
  { value: 'all', label: 'All' },
  { value: 'warning', label: 'Warning' },
  { value: 'critical', label: 'Critical' },
];

// "Ammonia (NH3)" is shown as "Ammonia" here
const shortLabel = (sensor) => sensorInfo(sensor).label.replace(/\s*\(.*\)$/, '');

// The device box of this page: a label and a select in one box (with one device, a label and its name)
function DevicePicker({ devices, value, onChange }) {
  if (devices.length === 1) {
    // One device: nothing to choose, so the same box just names it
    return (
      <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm sm:max-w-[262px]">
        <span className="text-muted">Device</span>
        <span className="truncate font-semibold text-ink">{devices[0].name || devices[0].deviceCode}</span>
      </div>
    );
  }
  return (
    <label className="relative flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-white pl-3 pr-9 text-sm sm:max-w-[262px]">
      <span className="text-muted">Device</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 appearance-none bg-transparent font-semibold text-ink focus-visible:outline-2 focus-visible:outline-brand"
      >
        {devices.map((device) => (
          <option key={device.deviceCode} value={device.deviceCode}>
            {device.name || device.deviceCode}
          </option>
        ))}
      </select>
      <Icon name="chevron" className="pointer-events-none absolute right-3 h-4 w-4 text-muted" />
    </label>
  );
}

function AlertCard({ alert, deviceName }) {
  const info = sensorInfo(alert.sensor);
  const unit = info.unit ? ` ${info.unit}` : '';
  return (
    <li className="rounded-[20px] border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Icon name={sensorIconName(alert.sensor)} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold leading-tight text-ink">{shortLabel(alert.sensor)}</h2>
            <p className="mt-1 text-sm text-muted">
              {formatValue(alert.sensor, alert.peakValue)}
              {unit}, limit {formatValue(alert.sensor, alert.limit)}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-brand-ink">
              <Icon name="sensor" className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{deviceName}</span>
            </p>
          </div>
        </div>
        <StatusChip status={alert.severity} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <dt className="text-xs font-medium text-muted">Started</dt>
          <dd className="mt-1 text-sm font-medium text-ink">{formatDateTime(alert.openedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted">Ended</dt>
          <dd className={`mt-1 text-sm ${alert.resolvedAt ? 'font-medium text-ink' : 'font-semibold text-brand'}`}>
            {alert.resolvedAt ? formatDateTime(alert.resolvedAt) : 'Still active'}
          </dd>
        </div>
      </dl>
    </li>
  );
}

const PAGER_BUTTON =
  'inline-flex h-11 items-center justify-center rounded-xl bg-neutral-bg px-5 text-sm font-semibold text-ink hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:text-neutral-text disabled:opacity-60 disabled:hover:bg-neutral-bg';

function AlertsPager({ page, totalPages, onChange }) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-3 sm:justify-end">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className={PAGER_BUTTON}>
        Previous
      </button>
      <p className="text-sm text-muted" aria-live="polite">
        Page {page} of {totalPages}
      </p>
      <button type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)} className={PAGER_BUTTON}>
        Next
      </button>
    </nav>
  );
}

function AlertsBody({ devices, device, onSelectDevice }) {
  const [level, setLevel] = useState('all'); // 'all' sends no filter to the backend
  const [page, setPage] = useState(1);
  const { data, error } = useAlertsPage(device.deviceCode, level === 'all' ? '' : level, page);

  function changeLevel(value) {
    setLevel(value);
    setPage(1);
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeading
        eyebrow="Notifications"
        title="Alerts"
        subtitle="Review warnings and critical events from your devices."
        compact
      />

      <div className="flex items-center gap-3">
        <DevicePicker devices={devices} value={device.deviceCode} onChange={onSelectDevice} />
        <div className="shrink-0 rounded-xl border border-line bg-white">
          <FilterMenu
            label="Filter by level"
            menuLabel="Level"
            options={LEVELS}
            value={level}
            onChange={changeLevel}
            active={level !== 'all'}
            align="right"
          />
        </div>
      </div>

      {error && !data && <Message>{error}</Message>}
      {!error && !data && <AlertsSkeleton />}

      {data && data.alerts.length === 0 && (
        <div className="rounded-[20px] border border-line bg-white px-5 py-8 text-center sm:py-9">
          <h2 className="font-display text-base font-semibold text-ink">No alerts to show</h2>
          <p className="mt-2 text-sm text-muted">
            Warnings and critical events will appear here when they occur.
          </p>
        </div>
      )}

      {data && data.alerts.length > 0 && (
        <>
          <ul className="space-y-3 sm:space-y-4">
            {data.alerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} deviceName={device.name || device.deviceCode} />
            ))}
          </ul>
          <AlertsPager page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </>
      )}
    </div>
  );
}

export default function Alerts() {
  usePageTitle('Alerts');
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
    <AppShell>
      {selected ? (
        <AlertsBody
          key={selected.deviceCode}
          devices={devices}
          device={selected}
          onSelectDevice={(code) => setSearchParams({ device: code }, { replace: true })}
        />
      ) : (
        <div className="space-y-6">
          <PageHeading
            eyebrow="Notifications"
            title="Alerts"
            subtitle="Review warnings and critical events from your devices."
            compact
          />
          {error && !devices && <Message>{error}</Message>}
          {!error && devices === null && (
            <Loading label="Loading your devices">
              <CardSkeleton lines={2} />
            </Loading>
          )}
          {devices && devices.length === 0 && (
            <div className="rounded-[20px] border border-dashed border-line bg-white p-6 text-center sm:p-10">
              <h2 className="font-display text-lg font-semibold text-ink">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Link a device to see its alerts.</p>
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
