import { useState } from 'react';
import Message from './Message';
import { ChartSkeleton } from './Skeleton';
import SeriesChart from './SeriesChart';
import { useSeries } from '../hooks/useSeries';
import { sensorInfo } from '../lib/sensors';
import { RANGES, rangeLabel } from '../lib/series';

// Pill buttons in one rounded bar. text = what is shown, name = the full name for screen readers.
function Segmented({ label, options, value, onChange, className = '' }) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1 rounded-xl bg-canvas p-1 ${className}`}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={option.key === value}
          aria-label={option.name}
          onClick={() => onChange(option.key)}
          className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand sm:flex-none sm:px-4 ${
            option.key === value ? 'bg-white text-brand shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

// The Dashboard chart: pick a sensor and one of the fixed ranges (1h, 6h, 24h, 7d).
// limits = the limits of this device ({ sensor: { min, max } }), drawn as dashed lines.
export default function TrendChart({ deviceCode, sensorKeys, limits = {}, className = '' }) {
  const [range, setRange] = useState('24h');
  const [picked, setPicked] = useState('');
  const sensor = sensorKeys.includes(picked) ? picked : sensorKeys[0];

  const { data, error, loading } = useSeries(deviceCode, sensor, range);
  const info = sensorInfo(sensor);
  const hasData = Boolean(data) && data.points.length > 0;

  return (
    <section
      aria-labelledby="trend-heading"
      className={`rounded-[20px] border border-line bg-white p-5 sm:p-6 ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="trend-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
            {info.label} trend
          </h2>
          <p className="mt-1.5 text-xs text-muted">
            Past {rangeLabel(range)}
            {info.unit ? ` · ${info.label.toLowerCase()} (${info.unit})` : ''}
          </p>
        </div>
        <Segmented
          label="Time range"
          value={range}
          onChange={setRange}
          options={RANGES.map((option) => ({ key: option.key, text: option.key, name: option.label }))}
        />
      </div>

      {sensorKeys.length > 1 && (
        <div role="group" aria-label="Sensor" className="mt-4 flex flex-wrap gap-2">
          {sensorKeys.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === sensor}
              onClick={() => setPicked(key)}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${
                key === sensor ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:bg-canvas'
              }`}
            >
              {sensorInfo(key).label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4">
        {error && !data && <Message>{error}</Message>}
        {error && data && <Message type="warning">Cannot refresh the chart. Showing the last data received.</Message>}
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
            tickKey={range}
            limit={limits[sensor]}
            label={`${info.label} over the last ${rangeLabel(range)}`}
          />
        )}
      </div>
    </section>
  );
}
