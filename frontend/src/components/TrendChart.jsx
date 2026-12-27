import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Alert from './Alert';
import { useSeries } from '../hooks/useSeries';
import { formatValue, sensorInfo } from '../lib/sensors';
import { RANGES, axisTicks, bucketLabel, fillBuckets, formatTick, formatTooltipTime, rangeLabel } from '../lib/series';

const BRAND = '#0f766e';
const LIMIT_LINE = '#d9a13c';
const MUTED = '#526762';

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

function ChartTooltip({ active, payload, sensor }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  if (point.avg === null) return null;
  const { unit } = sensorInfo(sensor);
  const withUnit = (value) => `${formatValue(sensor, value)}${unit ? ` ${unit}` : ''}`;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-sm shadow-card">
      <p className="font-medium text-ink">{formatTooltipTime(point.t)}</p>
      <p className="text-ink">Average: {withUnit(point.avg)}</p>
      <p className="text-xs text-muted">
        Low {formatValue(sensor, point.min)} · High {formatValue(sensor, point.max)}
      </p>
    </div>
  );
}

// limits = the limits of this device ({ sensor: { min, max } }); they are drawn as dashed lines.
// Mobile-first: the chart is shorter on phones and taller from sm and lg up.
export default function TrendChart({ deviceCode, sensorKeys, limits = {}, className = '' }) {
  const [range, setRange] = useState('24h');
  const [picked, setPicked] = useState('');
  const sensor = sensorKeys.includes(picked) ? picked : sensorKeys[0];

  const { data, error, loading } = useSeries(deviceCode, sensor, range);
  const info = sensorInfo(sensor);
  const limit = limits[sensor];
  const upper = limit && limit.max !== null ? limit.max : null;
  const lower = limit && limit.min !== null ? limit.min : null;
  const unit = info.unit ? ` ${info.unit}` : '';

  const points = useMemo(() => (data ? fillBuckets(data) : []), [data]);
  const hasData = Boolean(data) && data.points.length > 0;
  const fromMs = data ? new Date(data.from).getTime() : 0;
  const toMs = data ? new Date(data.to).getTime() : 0;
  const dotted = points.filter((point) => point.avg !== null).length <= 40;
  const lastIndex = points.reduce((last, point, index) => (point.avg !== null ? index : last), -1);

  // Keep the limit lines inside the chart, with a little room around the data
  const yDomain = useMemo(() => {
    const values = points.filter((p) => p.avg !== null).map((p) => p.avg);
    if (upper !== null) values.push(upper);
    if (lower !== null) values.push(lower);
    if (values.length === 0) return ['auto', 'auto'];
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const pad = (hi - lo) * 0.1 || 1;
    return [lo - pad, hi + pad];
  }, [points, upper, lower]);

  const gradientId = `trend-fill-${sensor}`;

  return (
    <section
      aria-labelledby="trend-heading"
      className={`rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6 ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="trend-heading" className="text-xl font-bold text-ink">
            Sensor trends
          </h2>
          <p className="mt-1 text-sm text-muted">
            {info.label} · Past {rangeLabel(range)}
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
        {error && !data && <Alert>{error}</Alert>}
        {error && data && <Alert type="warning">Cannot refresh the chart. Showing the last data received.</Alert>}
        {loading && !error && <p className="py-10 text-center text-muted">Loading chart...</p>}

        {data && !hasData && (
          <p className="rounded-lg border border-dashed border-line py-10 text-center text-muted">
            No readings in this period.
          </p>
        )}

        {hasData && (
          <>
            <div className="h-64 sm:h-72 lg:h-80" role="img" aria-label={`${info.label} over the last ${rangeLabel(range)}`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={BRAND} stopOpacity={0.18} />
                      <stop offset="100%" stopColor={BRAND} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#e6eeea" />
                  <XAxis
                    dataKey="t"
                    type="number"
                    scale="time"
                    domain={[fromMs, toMs]}
                    ticks={axisTicks(fromMs, toMs)}
                    tickFormatter={(ms) => formatTick(ms, range)}
                    tick={{ fontSize: 12, fill: MUTED }}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={10}
                  />
                  <YAxis
                    width={44}
                    domain={yDomain}
                    allowDataOverflow
                    tickCount={6}
                    tickFormatter={(value) => formatValue(sensor, value)}
                    tick={{ fontSize: 12, fill: MUTED }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<ChartTooltip sensor={sensor} />} />
                  {upper !== null && <ReferenceLine y={upper} stroke={LIMIT_LINE} strokeDasharray="5 5" />}
                  {lower !== null && <ReferenceLine y={lower} stroke={LIMIT_LINE} strokeDasharray="5 5" />}
                  <Area
                    type="monotone"
                    dataKey="avg"
                    stroke={BRAND}
                    strokeWidth={2.5}
                    fill={`url(#${gradientId})`}
                    dot={(dotProps) =>
                      dotProps.index === lastIndex ? (
                        <circle key={dotProps.index} cx={dotProps.cx} cy={dotProps.cy} r={5} fill={BRAND} stroke="#fff" strokeWidth={2} />
                      ) : dotted && dotProps.payload.avg !== null ? (
                        <circle key={dotProps.index} cx={dotProps.cx} cy={dotProps.cy} r={2} fill={BRAND} />
                      ) : (
                        <g key={dotProps.index} />
                      )
                    }
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 font-medium text-brand">
                <span className="h-2.5 w-2.5 rounded-full bg-brand" aria-hidden="true" />
                {info.label}
                {info.unit ? ` (${info.unit})` : ''}
              </p>
              <p className="font-medium text-warn-text">
                {upper !== null && <span>Upper limit: {formatValue(sensor, upper)}{unit}</span>}
                {upper !== null && lower !== null && <span aria-hidden="true"> · </span>}
                {lower !== null && <span>Lower limit: {formatValue(sensor, lower)}{unit}</span>}
              </p>
            </div>
            <p className="mt-2 text-xs text-muted">
              Each point is the average of one {bucketLabel(data.bucketSeconds)}. Gaps mean the device sent no data.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
