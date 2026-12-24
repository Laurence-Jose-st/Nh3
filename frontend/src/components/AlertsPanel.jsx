import { Link } from 'react-router-dom';
import { formatValue, sensorInfo } from '../lib/sensors';
import { timeAgo } from '../lib/format';

function AlertItem({ alert, now }) {
  const info = sensorInfo(alert.sensor);
  const open = !alert.resolvedAt;
  const unit = info.unit ? ` ${info.unit}` : '';
  return (
    <li className={`rounded-lg border p-3 ${open ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-slate-900">
          {info.label} {alert.direction === 'high' ? 'above' : 'below'} its limit
        </p>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
            open ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {open ? 'Open' : 'Resolved'}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-700">
        Reached {formatValue(alert.sensor, alert.peakValue)}
        {unit} (limit {formatValue(alert.sensor, alert.limit)}
        {unit})
      </p>
      <p className="mt-1 text-xs text-slate-500">
        {open
          ? `Opened ${timeAgo(alert.openedAt, now)}`
          : `Opened ${timeAgo(alert.openedAt, now)} · resolved ${timeAgo(alert.resolvedAt, now)}${
              alert.resolvedValue === null ? '' : ` at ${formatValue(alert.sensor, alert.resolvedValue)}${unit}`
            }`}
      </p>
    </li>
  );
}

// data = { openCount, alerts } from the backend; hasLimits = at least one limit is set on this device
export default function AlertsPanel({ deviceCode, data, error, hasLimits, now }) {
  const settings = `/settings?device=${encodeURIComponent(deviceCode)}`;
  return (
    <section aria-labelledby="alerts-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="alerts-heading" className="text-lg font-semibold text-slate-900">
          Alerts
        </h2>
        {data && data.openCount > 0 && (
          <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800">
            {data.openCount} open
          </span>
        )}
      </div>

      <div className="mt-4">
        {error && !data && <p className="text-sm text-red-700">{error}</p>}
        {!error && !data && <p className="text-sm text-slate-500">Loading alerts...</p>}

        {data && data.alerts.length === 0 && (
          <p className="text-sm text-slate-600">
            {hasLimits ? (
              'No alerts. Everything has stayed within its limits.'
            ) : (
              <>
                No limits are set yet, so there are no alerts.{' '}
                <Link to={settings} className="font-medium text-teal-700 hover:underline">
                  Set limits
                </Link>
              </>
            )}
          </p>
        )}

        {data && data.alerts.length > 0 && (
          <ul className="space-y-3">
            {data.alerts.map((alert) => (
              <AlertItem key={alert.id} alert={alert} now={now} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
