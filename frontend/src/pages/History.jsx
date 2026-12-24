import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import DeviceSelect from '../components/DeviceSelect';
import SelectField from '../components/SelectField';
import Field from '../components/Field';
import Alert from '../components/Alert';
import Pager from '../components/Pager';
import StatusChip from '../components/StatusChip';
import { api, apiDownload } from '../lib/api';
import { defaultRange, toDateInput } from '../lib/dates';
import { saveBlob } from '../lib/download';
import { HISTORY_PAGE_SIZE, buildHistoryQuery } from '../lib/history';
import { formatValue, orderedSensorKeys, sensorInfo } from '../lib/sensors';
import { sensorStatus } from '../lib/limits';
import { useHistory } from '../hooks/useHistory';
import { useLimits } from '../hooks/useLimits';

const PRIMARY =
  'min-h-11 rounded-lg bg-teal-700 px-4 py-3 text-base font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60';
const SECONDARY =
  'min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60';

const formatTime = (value) =>
  new Date(value).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

function DeviceHistory({ deviceCode }) {
  const [draft, setDraft] = useState(() => ({ sensor: '', ...defaultRange() }));
  const [applied, setApplied] = useState(draft);
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState('');
  const [sensorKeys, setSensorKeys] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const { data, error, loading } = useHistory(deviceCode, applied, page);
  const { limits } = useLimits(deviceCode);
  const hasLimits = Object.keys(limits).length > 0;
  const today = toDateInput(new Date());

  // The sensor filter lists the sensors this device reports
  useEffect(() => {
    let active = true;
    api(`/api/devices/${encodeURIComponent(deviceCode)}/latest`)
      .then((latest) => {
        if (active) setSensorKeys(orderedSensorKeys(latest.latest));
      })
      .catch(() => {
        // the filter still works with "All sensors"
      });
    return () => {
      active = false;
    };
  }, [deviceCode]);

  function setField(name) {
    return (event) => setDraft((current) => ({ ...current, [name]: event.target.value }));
  }

  function applyFilters(event) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setFilterError('The start date must be before the end date.');
      return;
    }
    setFilterError('');
    setApplied(draft);
    setPage(1);
  }

  function resetFilters() {
    const fresh = { sensor: '', ...defaultRange() };
    setFilterError('');
    setDraft(fresh);
    setApplied(fresh);
    setPage(1);
  }

  async function exportCsv() {
    setExportError('');
    setExporting(true);
    try {
      // The export covers every page of the current filters, not just the page on screen
      const blob = await apiDownload(
        `/api/devices/${encodeURIComponent(deviceCode)}/export.csv?${buildHistoryQuery(applied)}`
      );
      saveBlob(blob, `${deviceCode}-readings-${applied.from || 'start'}-to-${applied.to || 'now'}.csv`);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const sensorOptions = [
    { value: '', label: 'All sensors' },
    ...sensorKeys.map((key) => ({ value: key, label: sensorInfo(key).label })),
  ];
  const first = data ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? first + data.rows.length - 1 : 0;

  return (
    <div className="space-y-6">
      <form onSubmit={applyFilters} noValidate className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SelectField
            label="Sensor"
            id="history-sensor"
            value={draft.sensor}
            onChange={(value) => setDraft((current) => ({ ...current, sensor: value }))}
            options={sensorOptions}
          />
          <Field label="From" id="history-from" type="date" max={today} value={draft.from} onChange={setField('from')} />
          <Field label="To" id="history-to" type="date" max={today} value={draft.to} onChange={setField('to')} />
        </div>
        {filterError && <Alert>{filterError}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" className={PRIMARY}>
            Apply filters
          </button>
          <button type="button" onClick={resetFilters} className={SECONDARY}>
            Reset
          </button>
        </div>
      </form>

      <section aria-label="Readings">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600" aria-live="polite">
            {data && data.total > 0 && `Showing ${first}–${last} of ${data.total.toLocaleString('en-US')} readings`}
            {data && data.total === 0 && '0 readings'}
            {loading && 'Loading readings...'}
          </p>
          <button type="button" onClick={exportCsv} disabled={exporting || !data || data.total === 0} className={SECONDARY}>
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
        {exportError && (
          <div className="mt-3">
            <Alert>{exportError}</Alert>
          </div>
        )}

        <div className="mt-4">
          {error && <Alert>{error}</Alert>}

          {data && data.total === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white py-10 text-center text-slate-600">
              No readings match these filters.
            </p>
          )}

          {data && data.rows.length > 0 && (
            <>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="min-w-full text-left text-sm">
                  <caption className="sr-only">Readings for {deviceCode}</caption>
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-3 py-3 font-semibold sm:px-4">Time</th>
                      <th scope="col" className="px-3 py-3 font-semibold sm:px-4">Sensor</th>
                      <th scope="col" className="px-3 py-3 text-right font-semibold sm:px-4">Value</th>
                      <th scope="col" className="px-3 py-3 font-semibold sm:px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((row, index) => {
                      const info = sensorInfo(row.sensor);
                      const status = sensorStatus(row.value, limits[row.sensor]);
                      return (
                        <tr key={`${row.recordedAt}-${row.sensor}-${index}`}>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600 sm:px-4">{formatTime(row.recordedAt)}</td>
                          <td className="px-3 py-3 text-slate-900 sm:px-4">{info.label}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-slate-900 sm:px-4">
                            {formatValue(row.sensor, row.value)}
                            {info.unit ? ` ${info.unit}` : ''}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 sm:px-4">
                            {status === 'unset' ? <span className="text-slate-400">—</span> : <StatusChip status={status} />}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {hasLimits && <p className="mt-2 text-xs text-slate-500">Status is based on the current limits.</p>}
              {data.totalPages > 1 && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default function History() {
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
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">History</h1>
        <p className="mt-1 text-sm text-slate-600">Browse past readings and download them as a CSV file.</p>

        <div className="mt-6 space-y-6">
          {error && !devices && <Alert>{error}</Alert>}
          {!error && devices === null && <p className="text-slate-500">Loading your devices...</p>}

          {devices && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
              <h2 className="text-lg font-semibold text-slate-900">No device linked</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600">Link a device to see its history.</p>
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
              <DeviceHistory key={selected.deviceCode} deviceCode={selected.deviceCode} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
