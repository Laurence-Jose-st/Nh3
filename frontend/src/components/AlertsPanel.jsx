import { Link } from 'react-router-dom';
import Message from './Message';
import { AlertsSkeleton } from './Skeleton';
import Icon from './Icon';
import StatusChip from './StatusChip';
import { formatValue, sensorInfo } from '../lib/sensors';
import { STATUS, sensorStatus } from '../lib/limits';
import { formatWhen } from '../lib/format';

// An open alert is Warning or Critical by how far the worst reading went past the limit.
// If the limit was removed since, treat it as Critical.
function severity(alert, limit) {
  const status = sensorStatus(alert.peakValue, limit);
  return status === 'warning' ? 'warning' : 'critical';
}

function AlertItem({ alert, limit, now }) {
  const info = sensorInfo(alert.sensor);
  const open = !alert.resolvedAt;
  const level = severity(alert, limit);
  const unit = info.unit ? ` ${info.unit}` : '';
  return (
    <li className="flex items-start gap-3 rounded-xl border border-line bg-white p-3 sm:items-center">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
          open ? STATUS[level].tile : 'bg-canvas text-muted'
        }`}
      >
        <Icon name="alert" className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">
          {info.label} {alert.direction === 'high' ? 'above' : 'below'} limit
        </p>
        <p className="mt-0.5 text-sm text-muted">
          {formatValue(alert.sensor, alert.peakValue)}
          {unit} · {formatWhen(alert.openedAt, now)}
          {!open && ` · resolved ${formatWhen(alert.resolvedAt, now)}`}
        </p>
      </div>
      {open ? (
        <StatusChip status={level} />
      ) : (
        <span className="inline-flex shrink-0 items-center rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-muted">
          Resolved
        </span>
      )}
    </li>
  );
}

// data = { openCount, alerts } from the backend; hasLimits = at least one limit is set on this device
export default function AlertsPanel({ deviceCode, data, error, hasLimits, limits = {}, now, className = '' }) {
  const settings = `/settings?device=${encodeURIComponent(deviceCode)}`;
  const history = `/history?device=${encodeURIComponent(deviceCode)}`;
  return (
    <section
      aria-labelledby="alerts-heading"
      className={`rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="alerts-heading" className="text-xl font-bold text-ink">
          Recent alerts
        </h2>
        {data && data.openCount > 0 && (
          <span className="rounded-full bg-crit-bg px-2.5 py-1 text-xs font-semibold text-crit-text">
            {data.openCount} active
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-muted">Latest threshold events for this device.</p>

      <div className="mt-4">
        {error && !data && <Message>{error}</Message>}
        {!error && !data && <AlertsSkeleton />}

        {data && data.alerts.length === 0 && (
          <p className="text-sm text-muted">
            {hasLimits ? (
              'No alerts. Everything has stayed within its limits.'
            ) : (
              <>
                No limits are set yet, so there are no alerts.{' '}
                <Link to={settings} className="font-medium text-brand hover:underline">
                  Set limits
                </Link>
              </>
            )}
          </p>
        )}

        {data && data.alerts.length > 0 && (
          <ul className="space-y-3">
            {data.alerts.map((alert) => (
              <AlertItem key={alert.id} alert={alert} limit={limits[alert.sensor]} now={now} />
            ))}
          </ul>
        )}
      </div>

      <Link to={history} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">
        View history
      </Link>
    </section>
  );
}
