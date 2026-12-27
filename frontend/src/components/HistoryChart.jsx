import Message from './Message';
import { ChartSkeleton } from './Skeleton';
import SeriesChart from './SeriesChart';
import { useRangeSeries } from '../hooks/useRangeSeries';
import { sensorInfo } from '../lib/sensors';

const day = (value) => new Date(`${value}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' });
const year = (value) => value.slice(0, 4);

// "Jun 6 – Jun 12, 2026", or "Jun 6, 2026" for one day, or "Up to Jun 12, 2026" without a start
function rangeText(from, to) {
  if (!from && !to) return 'Last 7 days';
  if (from && to && from === to) return `${day(from)}, ${year(from)}`;
  if (from && to) return `${day(from)} – ${day(to)}, ${year(to)}`;
  if (from) return `Since ${day(from)}, ${year(from)}`;
  return `Up to ${day(to)}, ${year(to)}`;
}

function overviewText(bucketSeconds) {
  if (bucketSeconds >= 86400) return 'Daily overview';
  if (bucketSeconds === 3600) return 'Hourly overview';
  if (bucketSeconds > 3600) return `${bucketSeconds / 3600}-hour overview`;
  return `${bucketSeconds / 60}-minute overview`;
}

// Trend of one sensor over the days picked on the History page. limit = { min, max } of that sensor.
export default function HistoryChart({ deviceCode, sensor, from, to, limit }) {
  const { data, error, loading } = useRangeSeries(deviceCode, sensor, from, to);
  const info = sensorInfo(sensor);
  const hasData = Boolean(data) && data.points.length > 0;
  const spanDays = data ? (new Date(data.to) - new Date(data.from)) / 86400000 : 0;

  return (
    <section aria-labelledby="history-chart-heading" className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6">
      <h2 id="history-chart-heading" className="text-xl font-bold text-ink">
        {info.label} trend
      </h2>
      <p className="mt-1 text-sm text-muted">
        {rangeText(from, to)}
        {data ? ` · ${overviewText(data.bucketSeconds)}` : ''}
      </p>

      <div className="mt-4">
        {error && <Message>{error}</Message>}
        {loading && !error && <ChartSkeleton />}
        {data && !hasData && (
          <p className="rounded-lg border border-dashed border-line py-10 text-center text-muted">
            No readings in this period.
          </p>
        )}
        {hasData && (
          <SeriesChart
            series={data}
            sensor={sensor}
            tickKey={spanDays > 2 ? '7d' : '24h'}
            limit={limit}
            label={`${info.label} from ${rangeText(from, to)}`}
          />
        )}
      </div>
    </section>
  );
}
