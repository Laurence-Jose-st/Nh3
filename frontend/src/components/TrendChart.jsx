import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Alert from './Alert';
import { useSeries } from '../hooks/useSeries';
import { formatValue, sensorInfo } from '../lib/sensors';
import { RANGES, axisTicks, bucketLabel, fillBuckets, formatTick, formatTooltipTime, rangeLabel } from '../lib/series';

function chip(active) {
  return `min-h-11 rounded-lg border px-4 py-2 text-sm font-medium ${
    active
      ? 'border-teal-700 bg-teal-700 text-white'
      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
  }`;
}

function ChartTooltip({ active, payload, sensor }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  if (point.avg === null) return null;
  const { unit } = sensorInfo(sensor);
  const withUnit = (value) => `${formatValue(sensor, value)}${unit ? ` ${unit}` : ''}`;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow">
      <p className="font-medium text-slate-900">{formatTooltipTime(point.t)}</p>
      <p className="text-slate-700">Average: {withUnit(point.avg)}</p>
      <p className="text-xs text-slate-500">
        Low {formatValue(sensor, point.min)} · High {formatValue(sensor, point.max)}
      </p>
    </div>
  );
}

// Mobile-first: buttons wrap on small screens, the chart is shorter on phones and taller from sm up.
export default function TrendChart({ deviceCode, sensorKeys }) {
  const [range, setRange] = useState('24h');
  const [picked, setPicked] = useState('');
  const sensor = sensorKeys.includes(picked) ? picked : sensorKeys[0];

  const { data, error, loading } = useSeries(deviceCode, sensor, range);
  const info = sensorInfo(sensor);
  const points = useMemo(() => (data ? fillBuckets(data) : []), [data]);
  const hasData = Boolean(data) && data.points.length > 0;
  const fromMs = data ? new Date(data.from).getTime() : 0;
  const toMs = data ? new Date(data.to).getTime() : 0;
  const dotted = points.filter((point) => point.avg !== null).length <= 40;

  return (
    <section aria-labelledby="trend-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="trend-heading" className="text-lg font-semibold text-slate-900">
        Trend
      </h2>

      <div className="mt-4 space-y-3">
        <div role="group" aria-label="Sensor" className="flex flex-wrap gap-2">
          {sensorKeys.map((key) => (
            <button key={key} type="button" aria-pressed={key === sensor} onClick={() => setPicked(key)} className={chip(key === sensor)}>
              {sensorInfo(key).label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Time range" className="flex flex-wrap gap-2">
          {RANGES.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={option.key === range}
              onClick={() => setRange(option.key)}
              className={chip(option.key === range)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 text-sm font-medium text-slate-700">
        {info.label}
        {info.unit ? ` (${info.unit})` : ''} · last {rangeLabel(range)}
      </p>

      <div className="mt-2">
        {error && !data && <Alert>{error}</Alert>}
        {error && data && <Alert type="warning">Cannot refresh the chart. Showing the last data received.</Alert>}
        {loading && !error && <p className="py-10 text-center text-slate-500">Loading chart...</p>}

        {data && !hasData && (
          <p className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-slate-600">
            No readings in this period.
          </p>
        )}

        {hasData && (
          <>
            <div className="h-64 sm:h-80" role="img" aria-label={`${info.label} over the last ${rangeLabel(range)}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="t"
                    type="number"
                    scale="time"
                    domain={[fromMs, toMs]}
                    ticks={axisTicks(fromMs, toMs)}
                    tickFormatter={(ms) => formatTick(ms, range)}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                  />
                  <YAxis
                    width={44}
                    domain={['auto', 'auto']}
                    tickFormatter={(value) => formatValue(sensor, value)}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                  />
                  <Tooltip content={<ChartTooltip sensor={sensor} />} />
                  <Line
                    type="monotone"
                    dataKey="avg"
                    stroke="#0f766e"
                    strokeWidth={2}
                    dot={dotted ? { r: 2 } : false}
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Each point is the average of one {bucketLabel(data.bucketSeconds)}. Gaps mean the device sent no data.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
