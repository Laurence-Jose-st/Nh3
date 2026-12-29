import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import DeviceSelect from '../components/DeviceSelect';
import SelectField from '../components/SelectField';
import Field from '../components/Field';
import Message from '../components/Message';
import { CardSkeleton, Loading, TableSkeleton } from '../components/Skeleton';
import Pager from '../components/Pager';
import PageHeading from '../components/PageHeading';
import HistoryChart from '../components/HistoryChart';
import StatusChip from '../components/StatusChip';
import { api, apiDownload } from '../lib/api';
import { defaultRange, toDateInput } from '../lib/dates';
import { saveBlob } from '../lib/download';
import { buildHistoryQuery } from '../lib/history';
import { formatValue, orderedSensorKeys, sensorInfo } from '../lib/sensors';
import { sensorStatus } from '../lib/limits';
import { useHistory } from '../hooks/useHistory';
import { useLimits } from '../hooks/useLimits';
import { usePageTitle } from '../hooks/usePageTitle';

const BUTTON =
  'flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60';
const SECONDARY = `${BUTTON} border border-line bg-white text-ink hover:bg-canvas`;

const ALL = 'all'; // the "All sensors" choice; the backend gets no sensor filter for it

const datePart = (value) => new Date(value).toLocaleDateString([], { month: 'short', day: 'numeric' });
const timePart = (value) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// Everything on the page that needs the list of sensors, so it renders once that list is known.
function HistoryBody({ device, picker, sensorKeys }) {
  const deviceCode = device.deviceCode;
  const [draft, setDraft] = useState(() => ({ sensor: ALL, ...defaultRange() }));
  const [applied, setApplied] = useState(draft); // the last valid filters; the page follows these
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const query = { sensor: applied.sensor === ALL ? '' : applied.sensor, from: applied.from, to: applied.to };
  const { data, error, loading } = useHistory(deviceCode, query, page);
  const { limits } = useLimits(deviceCode);
  const hasLimits = Object.keys(limits).length > 0;
  const today = toDateInput(new Date());
  const chartSensor = query.sensor;
  const info = chartSensor ? sensorInfo(chartSensor) : null;

  // Filters apply as soon as they are valid, so there is no Apply button
  function change(name, value) {
    const next = { ...draft, [name]: value };
    setDraft(next);
    if (next.from && next.to && next.from > next.to) {
      setFilterError('The start date must be before the end date.');
      return;
    }
    setFilterError('');
    setApplied(next);
    setPage(1);
  }

  async function exportCsv() {
    setExportError('');
    setExporting(true);
    try {
      // The export covers every page of the current filters, not just the page on screen
      const blob = await apiDownload(
        `/api/devices/${encodeURIComponent(deviceCode)}/export.csv?${buildHistoryQuery(query)}`
      );
      saveBlob(blob, `${deviceCode}-readings-${applied.from || 'start'}-to-${applied.to || 'now'}.csv`);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const sensorOptions = [
    { value: ALL, label: 'All sensors' },
    ...sensorKeys.map((key) => ({ value: key, label: sensorInfo(key).label })),
  ];
  const first = data ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? first + data.rows.length - 1 : 0;

  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="Monitoring / Historical data"
        title="History"
        subtitle={`Explore past readings for ${device.name || deviceCode}.`}
      >
        <button type="button" onClick={exportCsv} disabled={exporting || !data || data.total === 0} className={`${SECONDARY} w-fit`}>
          {exporting ? 'Exporting...' : 'Export CSV'}
        </button>
      </PageHeading>
      {exportError && <Message>{exportError}</Message>}

      {picker}

      <section aria-label="Filters" className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:w-[40rem]">
            <Field label="From" id="history-from" type="date" max={today} value={draft.from} onChange={(e) => change('from', e.target.value)} />
            <Field label="To" id="history-to" type="date" max={today} value={draft.to} onChange={(e) => change('to', e.target.value)} />
            <div className="col-span-2 sm:col-span-1">
              <SelectField label="Sensor" id="history-sensor" value={draft.sensor} onChange={(value) => change('sensor', value)} options={sensorOptions} />
            </div>
          </div>
          <div className="lg:text-right">
            <div>
              <p className="text-sm font-semibold text-ink">
                {device.name ? `${device.name} · ` : ''}
                {deviceCode}
              </p>
              <p className="text-sm text-muted">Times in your local time</p>
            </div>
          </div>
        </div>
        {filterError && (
          <div className="mt-4">
            <Message>{filterError}</Message>
          </div>
        )}
      </section>

      {chartSensor ? (
        <HistoryChart deviceCode={deviceCode} sensor={chartSensor} from={applied.from} to={applied.to} limit={limits[chartSensor]} />
      ) : (
        <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-center text-sm text-muted">
          Choose a sensor to see its trend chart.
        </p>
      )}

      <section aria-labelledby="readings-heading" className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <div className="flex items-baseline justify-between gap-3 p-4 sm:p-6">
          <h2 id="readings-heading" className="text-xl font-bold text-ink">
            Sensor readings
          </h2>
          <p className="text-sm text-muted">{info ? `${info.label}${info.unit ? ` · ${info.unit}` : ''}` : 'All sensors'}</p>
        </div>

        {error && (
          <div className="px-4 pb-4 sm:px-6">
            <Message>{error}</Message>
          </div>
        )}
        {loading && !error && <TableSkeleton />}

        {data && data.total === 0 && (
          <p className="border-t border-line py-10 text-center text-muted">No readings match these filters.</p>
        )}

        {data && data.rows.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <caption className="sr-only">Readings for {deviceCode}</caption>
                <thead className="bg-canvas text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold sm:px-6">Timestamp</th>
                    <th scope="col" className={`px-3 py-3 font-semibold ${query.sensor ? 'hidden sm:table-cell' : ''}`}>Sensor</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Value</th>
                    <th scope="col" className="px-3 py-3 font-semibold sm:px-6">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.rows.map((row, index) => {
                    const rowInfo = sensorInfo(row.sensor);
                    const status = sensorStatus(row.value, limits[row.sensor]);
                    return (
                      <tr key={`${row.recordedAt}-${row.sensor}-${index}`}>
                        <td className="px-4 py-3 text-muted sm:whitespace-nowrap sm:px-6">
                          <span className="block sm:inline">{datePart(row.recordedAt)}</span>
                          <span className="hidden sm:inline">, </span>
                          <span className="block whitespace-nowrap sm:inline">{timePart(row.recordedAt)}</span>
                        </td>
                        <td className={`px-3 py-3 text-ink ${query.sensor ? 'hidden sm:table-cell' : ''}`}>{rowInfo.label}</td>
                        <td className="whitespace-nowrap px-3 py-3 font-semibold text-ink">
                          {formatValue(row.sensor, row.value)}
                          {rowInfo.unit ? ` ${rowInfo.unit}` : ''}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 sm:px-6">
                          {status === 'unset' ? <span className="text-muted">—</span> : <StatusChip status={status} />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-line p-3 sm:px-6">
              <Pager
                page={data.page}
                totalPages={data.totalPages}
                onChange={setPage}
                summary={`${first.toLocaleString('en-US')}–${last.toLocaleString('en-US')} of ${data.total.toLocaleString('en-US')}`}
              />
              {hasLimits && <p className="mt-2 text-xs text-muted">Status is based on the current limits.</p>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// Finds out which sensors the device reports (for the Sensor list), then shows the page body.
function DeviceHistory({ device, picker }) {
  const [sensorKeys, setSensorKeys] = useState(null); // null while loading

  useEffect(() => {
    let active = true;
    api(`/api/devices/${encodeURIComponent(device.deviceCode)}/latest`)
      .then((latest) => {
        if (active) setSensorKeys(orderedSensorKeys(latest.latest));
      })
      .catch(() => {
        if (active) setSensorKeys([]); // the page still works with "All sensors"
      });
    return () => {
      active = false;
    };
  }, [device.deviceCode]);

  if (sensorKeys === null) {
    return (
      <div className="space-y-6">
        <PageHeading eyebrow="Monitoring / Historical data" title="History" subtitle={`Explore past readings for ${device.name || device.deviceCode}.`} />
        <Loading label="Loading history" className="space-y-6">
          <CardSkeleton lines={1} />
          <CardSkeleton lines={4} />
        </Loading>
      </div>
    );
  }
  return <HistoryBody device={device} picker={picker} sensorKeys={sensorKeys} />;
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
    <div className="min-h-dvh bg-canvas">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {selected ? (
          <DeviceHistory
            key={selected.deviceCode}
            device={selected}
            picker={
              devices.length > 1 && (
                <DeviceSelect
                  devices={devices}
                  value={selected.deviceCode}
                  onChange={(code) => setSearchParams({ device: code }, { replace: true })}
                />
              )
            }
          />
        ) : (
          <div className="space-y-6">
            <PageHeading eyebrow="Monitoring / Historical data" title="History" subtitle="Explore past readings." />
            {error && !devices && <Message>{error}</Message>}
            {!error && devices === null && <Loading label="Loading your devices"><CardSkeleton lines={2} /></Loading>}
            {devices && devices.length === 0 && (
              <div className="rounded-2xl border border-dashed border-line bg-white p-6 text-center sm:p-10">
                <h2 className="text-lg font-semibold text-ink">No device linked</h2>
                <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Link a device to see its history.</p>
                <Link
                  to="/add-device"
                  className="mx-auto mt-5 flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white hover:bg-brand-dark sm:w-auto"
                >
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
