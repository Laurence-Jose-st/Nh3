import FilterMenu from './FilterMenu';
import Message from './Message';
import { ChartSkeleton } from './Skeleton';
import SeriesChart from './LazySeriesChart';
import { useRangeSeries } from '../hooks/useRangeSeries';
import { chartRange } from '../lib/dates';
import { sensorInfo } from '../lib/sensors';

// A day has no time zone, so it is read and written in the same one
const day = (value) => new Date(value).toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
const year = (value) => value.slice(0, 4);

// "Jun 6 – Jun 12, 2026", or "Jun 6, 2026" for one day, or "Since Jun 6, 2026" without an end
function rangeText(from, to) {
  if (from === to) return `${day(from)}, ${year(from)}`;
  if (to) return `${day(from)} – ${day(to)}, ${year(to)}`;
  return `Since ${day(from)}, ${year(from)}`;
}

// Trend of one sensor over the days picked on the History page. limit = { min, max } of that sensor.
export default function HistoryChart({ deviceCode, sensor, sensorKeys = [], onSensorChange, from: pickedFrom, to: pickedTo, limit }) {
  const { from, to } = chartRange(pickedFrom, pickedTo);
  const { data, error, loading } = useRangeSeries(deviceCode, sensor, from, to);
  const info = sensorInfo(sensor);
  const hasData = Boolean(data) && data.points.length > 0;
  const spanDays = data ? (new Date(data.to) - new Date(data.from)) / 86400000 : 0;

  return (
    <section aria-labelledby="history-chart-heading" className="rounded-[20px] border border-line bg-white p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="history-chart-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
            {info.label} trend
          </h2>
          <p className="mt-1.5 text-xs text-muted">
            {rangeText(from, to)}
            {!pickedFrom && ' (7 days, because From is empty)'}
          </p>
        </div>
        {sensorKeys.length > 1 && (
          <FilterMenu
            label="Choose sensor"
            menuLabel="Sensor"
            options={sensorKeys.map((key) => ({ value: key, label: sensorInfo(key).label }))}
            value={sensor}
            onChange={onSensorChange}
          />
        )}
      </div>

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
