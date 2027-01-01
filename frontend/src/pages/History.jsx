import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppShell from '../components/AppShell';
import Field from '../components/Field';
import FilterMenu from '../components/FilterMenu';
import HistoryChart from '../components/HistoryChart';
import Icon from '../components/Icon';
import Message from '../components/Message';
import PageHeading from '../components/PageHeading';
import Pager from '../components/Pager';
import { CardSkeleton, Loading, TableSkeleton } from '../components/Skeleton';
import StatusChip from '../components/StatusChip';
import { btnPrimary, btnSecondary } from '../components/buttons';
import { api, apiDownload } from '../lib/api';
import { defaultRange, toDateInput } from '../lib/dates';
import { saveBlob } from '../lib/download';
import { formatReadingTime } from '../lib/format';
import { buildHistoryQuery } from '../lib/history';
import { formatValue, orderedSensorKeys, sensorInfo } from '../lib/sensors';
import { shownTimeZone } from '../lib/timeZones';
import { useHistory } from '../hooks/useHistory';
import { useLimits } from '../hooks/useLimits';
import { usePageTitle } from '../hooks/usePageTitle';

const ALL = 'all'; // "All statuses"; the backend gets no status filter for it

const STATUS_CHOICES = [
  { value: ALL, label: 'All statuses' },
  { value: 'normal', label: 'Normal' },
  { value: 'warning', label: 'Warning' },
  { value: 'critical', label: 'Critical' },
];

// A value with its unit, for example "0.18 mg/L"; "—" when the device sent nothing for that sensor at that time
function cellText(sensorKey, value, limit) {
  if (value === undefined || value === null) return '—';
  const { unit } = sensorInfo(sensorKey);
  return `${formatValue(sensorKey, value, limit)}${unit ? ` ${unit}` : ''}`;
}

// Short form for the phone list, where there is no column heading: "pH 7.2", "58 % humidity", "0.12 mg/L ammonia"
function phoneText(sensorKey, value, limit) {
  const text = cellText(sensorKey, value, limit);
  if (text === '—') return text;
  if (sensorKey === 'ph') return `pH ${text}`;
  if (sensorKey === 'humidity') return `${text} humidity`;
  if (sensorKey === 'chlorine') return `${text} chlorine`;
  if (sensorKey === 'ammonia') return `${text} ammonia`;
  return text;
}

// Everything on the page that needs the list of sensors, so it renders once that list is known.
function HistoryBody({ device, sensorKeys }) {
  const deviceCode = device.deviceCode;
  const [draft, setDraft] = useState(() => defaultRange()); // what is typed in the date fields
  const [applied, setApplied] = useState(draft); // the range the page follows (set by "Apply range")
  const [status, setStatus] = useState(ALL);
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [chartSensor, setChartSensor] = useState(() => (sensorKeys.includes('ammonia') ? 'ammonia' : sensorKeys[0] || ''));

  const query = { status: status === ALL ? '' : status, from: applied.from, to: applied.to };
  const { data, error, loading } = useHistory(deviceCode, query, page);
  const { limits } = useLimits(deviceCode);
  const hasLimits = Object.keys(limits).length > 0;
  const today = toDateInput(new Date());

  function applyRange(event) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setFilterError('The start date must be before the end date.');
      return;
    }
    setFilterError('');
    setApplied(draft);
    setPage(1);
  }

  function cancelRange() {
    setDraft(applied);
    setFilterError('');
  }

  function changeStatus(value) {
    setStatus(value);
    setPage(1);
  }

  async function exportCsv() {
    setExportError('');
    setExporting(true);
    try {
      // The export covers every reading in the applied date range, not just the page on screen
      const blob = await apiDownload(
        `/api/devices/${encodeURIComponent(deviceCode)}/export.csv?${buildHistoryQuery(
          { from: applied.from, to: applied.to },
          { timeZone: shownTimeZone() || '' }
        )}`
      );
      saveBlob(blob, `${deviceCode}-readings-${applied.from || 'start'}-to-${applied.to || 'now'}.csv`);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const first = data ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? first + data.rows.length - 1 : 0;
  const noReadingsInRange = data && data.total === 0 && status === ALL;
  const statusLabel = STATUS_CHOICES.find((choice) => choice.value === status).label;

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeading
        title="History"
        subtitle={`Review dated readings from ${device.name || deviceCode}.`}
        compact
        action={
          <button
            type="button"
            onClick={exportCsv}
            disabled={exporting || !data || data.total === 0}
            className={btnSecondary}
          >
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        }
      />
      {exportError && <Message>{exportError}</Message>}

      <form
        data-tour="history-filters"
        aria-label="Date range"
        noValidate
        onSubmit={applyRange}
        className="rounded-[20px] border border-line bg-white p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From" id="history-from" type="date" max={today} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          <Field label="To" id="history-to" type="date" max={today} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </div>
        {filterError && (
          <div className="mt-4">
            <Message>{filterError}</Message>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="submit" className={btnPrimary}>
            Apply range
          </button>
          <button type="button" onClick={cancelRange} className={btnSecondary}>
            Cancel
          </button>
        </div>
      </form>

      {sensorKeys.length > 0 && !noReadingsInRange && (
        <HistoryChart
          deviceCode={deviceCode}
          sensor={chartSensor}
          sensorKeys={sensorKeys}
          onSensorChange={setChartSensor}
          from={applied.from}
          to={applied.to}
          limit={limits[chartSensor]}
        />
      )}

      {noReadingsInRange ? (
        <section aria-labelledby="readings-heading" className="rounded-[20px] border border-line bg-white px-5 py-8 text-center sm:px-8">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
            <Icon name="calendar" className="h-5 w-5" />
          </span>
          <h2 id="readings-heading" className="mt-3 font-display text-[22px] font-semibold leading-tight text-ink">
            No readings in this range
          </h2>
          <p className="mt-2 text-sm text-muted">Choose another date range to view or export readings.</p>
        </section>
      ) : (
        <section aria-labelledby="readings-heading" className="rounded-[20px] border border-line bg-white">
          <div className="flex items-center justify-between gap-3 px-5 pt-4 sm:pt-5">
            <h2 id="readings-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
              Readings
            </h2>
            <div className="flex items-center gap-2">
              {status !== ALL && (
                <button
                  type="button"
                  onClick={() => changeStatus(ALL)}
                  className="min-h-11 rounded-lg px-2 text-sm font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                >
                  {statusLabel} only · Clear
                </button>
              )}
              <FilterMenu
                label="Filter by status"
                menuLabel="Status"
                options={STATUS_CHOICES}
                value={status}
                onChange={changeStatus}
                active={status !== ALL}
              />
            </div>
          </div>

          {error && (
            <div className="px-5 pb-5">
              <Message>{error}</Message>
            </div>
          )}
          {loading && !error && (
            <div className="px-5 pb-5">
              <TableSkeleton />
            </div>
          )}

          {data && data.total === 0 && (
            <p className="px-5 pb-8 pt-4 text-center text-sm text-muted">No {statusLabel.toLowerCase()} readings in this range.</p>
          )}

          {data && data.rows.length > 0 && (
            <>
              {/* From lg up: a table with a column per sensor. Below that it does not fit: a list, one entry per reading time. */}
              <div className="mt-3 hidden overflow-x-auto px-5 lg:block">
                <table className="min-w-full text-left text-sm">
                  <caption className="sr-only">Readings for {deviceCode}</caption>
                  <thead>
                    <tr className="bg-brand-soft text-[13px] text-ink">
                      <th scope="col" className="whitespace-nowrap px-3 py-3 font-semibold">Date and time</th>
                      {sensorKeys.map((key) => (
                        <th key={key} scope="col" className="whitespace-nowrap px-3 py-3 font-semibold">
                          {sensorInfo(key).label}
                        </th>
                      ))}
                      <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.rows.map((row) => (
                      <tr key={row.recordedAt}>
                        <td className="px-3 py-4 text-ink">{formatReadingTime(row.recordedAt)}</td>
                        {sensorKeys.map((key) => (
                          <td key={key} className="whitespace-nowrap px-3 py-4 text-ink">
                            {cellText(key, row.values[key], limits[key])}
                          </td>
                        ))}
                        <td className="whitespace-nowrap px-3 py-4">
                          {row.status === 'unset' ? <span className="text-muted">—</span> : <StatusChip status={row.status} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="mt-3 divide-y divide-line border-t border-line px-5 lg:hidden">
                {data.rows.map((row) => (
                  <li key={row.recordedAt} className="flex items-start justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{formatReadingTime(row.recordedAt)}</p>
                      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-5 text-muted">
                        {sensorKeys.map((key) => (
                          <span key={key} className="whitespace-nowrap">
                            {phoneText(key, row.values[key], limits[key])}
                          </span>
                        ))}
                      </p>
                    </div>
                    {row.status === 'unset' ? <span className="text-muted">—</span> : <StatusChip status={row.status} />}
                  </li>
                ))}
              </ul>

              <div className="border-t border-line p-3 sm:px-5">
                <Pager
                  page={data.page}
                  totalPages={data.totalPages}
                  onChange={setPage}
                  summary={`${first.toLocaleString('en-US')}–${last.toLocaleString('en-US')} of ${data.total.toLocaleString('en-US')}`}
                />
                <p className="mt-2 text-xs text-muted">
                  {shownTimeZone() ? `Times are in the ${shownTimeZone().replace(/_/g, ' ')} time zone.` : 'Times are in your local time.'}
                  {hasLimits ? ' Status is the worst status among the sensors in that row, based on the current limits.' : ''}
                </p>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

// Finds out which sensors the device reports (for the table columns and the chart), then shows the page body.
function DeviceHistory({ device }) {
  const [sensorKeys, setSensorKeys] = useState(null); // null while loading

  useEffect(() => {
    let active = true;
    api(`/api/devices/${encodeURIComponent(device.deviceCode)}/latest`)
      .then((latest) => {
        if (active) setSensorKeys(orderedSensorKeys(latest.latest));
      })
      .catch(() => {
        if (active) setSensorKeys([]); // the page still works, with no sensor columns
      });
    return () => {
      active = false;
    };
  }, [device.deviceCode]);

  if (sensorKeys === null) {
    return (
      <div className="space-y-6">
        <PageHeading title="History" subtitle={`Review dated readings from ${device.name || device.deviceCode}.`} />
        <Loading label="Loading history" className="space-y-6">
          <CardSkeleton lines={1} />
          <CardSkeleton lines={4} />
        </Loading>
      </div>
    );
  }
  return <HistoryBody device={device} sensorKeys={sensorKeys} />;
}

export default function History() {
  usePageTitle('History');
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
    <AppShell
      devices={devices || undefined}
      selectedCode={selected ? selected.deviceCode : ''}
      onSelectDevice={(code) => setSearchParams({ device: code }, { replace: true })}
    >
      {selected ? (
        <DeviceHistory key={selected.deviceCode} device={selected} />
      ) : (
        <div className="space-y-6">
          <PageHeading title="History" subtitle="Review dated readings." />
          {error && !devices && <Message>{error}</Message>}
          {!error && devices === null && (
            <Loading label="Loading your devices">
              <CardSkeleton lines={2} />
            </Loading>
          )}
          {devices && devices.length === 0 && (
            <div className="rounded-[20px] border border-dashed border-line bg-white p-6 text-center sm:p-10">
              <h2 className="font-display text-lg font-semibold text-ink">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Link a device to see its history.</p>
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
