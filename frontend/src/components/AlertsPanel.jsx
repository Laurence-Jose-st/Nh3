import { Link } from 'react-router-dom';
import Message from './Message';
import { AlertsSkeleton } from './Skeleton';
import StatusChip from './StatusChip';
import { alertLimit, formatValue, sensorInfo } from '../lib/sensors';
import { sensorStatus } from '../lib/limits';
import { btnSecondary } from './buttons';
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
    <li className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">
          {info.label} {alert.direction === 'high' ? 'above' : 'below'} limit
        </p>
        <p className="mt-1.5 text-xs text-muted">
          {formatWhen(alert.openedAt, now)} · {formatValue(alert.sensor, alert.peakValue, alertLimit(alert))}
          {unit}
          {!open && ` · resolved ${formatWhen(alert.resolvedAt, now)}`}
        </p>
      </div>
      {open ? (
        <StatusChip status={level} />
      ) : (
        <span className="inline-flex h-[26px] shrink-0 items-center rounded-full bg-neutral-bg px-3 text-[13px] font-semibold text-neutral-text">
          Resolved
        </span>
      )}
    </li>
  );
}

// data = { openCount, alerts } from the backend; hasLimits = at least one limit is set on this device
export default function AlertsPanel({ deviceCode, data, error, hasLimits, limits = {}, now, className = '' }) {
  const settings = `/devices/${encodeURIComponent(deviceCode)}/settings`;
  const history = `/history?device=${encodeURIComponent(deviceCode)}`;
  return (
    <section
      aria-labelledby="alerts-heading"
      className={`rounded-[20px] border border-line bg-white p-5 sm:p-6 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="alerts-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
          Recent alerts
        </h2>
        {data && data.openCount > 0 && (
          <span className="inline-flex h-[26px] items-center rounded-full bg-crit-bg px-3 text-[13px] font-semibold text-crit-text">
            {data.openCount} active
          </span>
        )}
      </div>

      <div className="mt-5">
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
          <ul className="space-y-6">
            {data.alerts.map((alert) => (
              <AlertItem key={alert.id} alert={alert} limit={limits[alert.sensor]} now={now} />
            ))}
          </ul>
        )}
      </div>

      <Link to={history} className={`${btnSecondary} mt-6`}>
        View history
      </Link>
    </section>
  );
}
