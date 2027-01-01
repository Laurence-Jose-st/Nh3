import { useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatLimit, formatValue, sensorInfo } from '../lib/sensors';
import { axisTicks, bucketLabel, fillBuckets, formatTick, furthestPastLimit, formatTooltipTime } from '../lib/series';

const BRAND = '#1e6fe0';
const LIMIT_LINE = '#b07a14'; // 3.7:1 on white
const PEAK = '#b45309';
const MUTED = '#51607a';

function ChartTooltip({ active, payload, sensor, limit }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  if (point.avg === null) return null;
  const { unit } = sensorInfo(sensor);
  const withUnit = (value) => `${formatValue(sensor, value, limit)}${unit ? ` ${unit}` : ''}`;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-sm shadow-card">
      <p className="font-medium text-ink">{formatTooltipTime(point.t)}</p>
      <p className="text-ink">Average: {withUnit(point.avg)}</p>
      <p className="text-xs text-muted">
        Low {formatValue(sensor, point.min, limit)} · High {formatValue(sensor, point.max, limit)}
      </p>
    </div>
  );
}

// The line chart shared by the Dashboard and the History page.
// series = the /series response, tickKey = '24h' for clock times on the axis or '7d' for dates,
// limit = { min, max } of this sensor (drawn as dashed lines, with a marker on the reading furthest past one).
// The line is the average; the light band around it runs from the lowest to the highest reading.
export default function SeriesChart({ series, sensor, tickKey, limit, label }) {
  const info = sensorInfo(sensor);
  const upper = limit && limit.max !== null ? limit.max : null;
  const lower = limit && limit.min !== null ? limit.min : null;
  const unit = info.unit ? ` ${info.unit}` : '';

  const points = useMemo(() => fillBuckets(series), [series]);
  const fromMs = new Date(series.from).getTime();
  const toMs = new Date(series.to).getTime();
  const dotted = points.filter((point) => point.avg !== null).length <= 40;
  const lastIndex = points.reduce((last, point, index) => (point.avg !== null ? index : last), -1);

  // This reading gets a marker
  const peak = useMemo(() => furthestPastLimit(points, upper, lower), [points, upper, lower]);

  // Keep the band and the limit lines inside the chart, with a little room around them
  const yDomain = useMemo(() => {
    const values = points.filter((p) => p.avg !== null).flatMap((p) => p.range);
    if (upper !== null) values.push(upper);
    if (lower !== null) values.push(lower);
    if (values.length === 0) return ['auto', 'auto'];
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const pad = (hi - lo) * 0.1 || 1;
    return [lo - pad, hi + pad];
  }, [points, upper, lower]);

  const gradientId = `fill-${sensor}`;

  return (
    <>
      <div className="h-64 sm:h-72 lg:h-80" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={BRAND} stopOpacity={0.18} />
                <stop offset="100%" stopColor={BRAND} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#e3ebf6" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[fromMs, toMs]}
              ticks={axisTicks(fromMs, toMs)}
              tickFormatter={(ms) => formatTick(ms, tickKey)}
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
            <Tooltip content={<ChartTooltip sensor={sensor} limit={limit} />} />
            {upper !== null && <ReferenceLine y={upper} stroke={LIMIT_LINE} strokeDasharray="5 5" />}
            {lower !== null && <ReferenceLine y={lower} stroke={LIMIT_LINE} strokeDasharray="5 5" />}
            <Area
              className="range-band"
              type="monotone"
              dataKey="range"
              stroke="none"
              fill={BRAND}
              fillOpacity={0.22}
              dot={false}
              activeDot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="avg"
              stroke={BRAND}
              strokeWidth={2.5}
              fill={`url(#${gradientId})`}
              dot={(dotProps) => {
                const { index, cx, cy, payload } = dotProps;
                if (index === lastIndex) {
                  return <circle key={index} cx={cx} cy={cy} r={5} fill={BRAND} stroke="#fff" strokeWidth={2} />;
                }
                if (dotted && payload.avg !== null) return <circle key={index} cx={cx} cy={cy} r={2} fill={BRAND} />;
                return <g key={index} />;
              }}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            {peak && <ReferenceDot x={peak.t} y={peak.value} r={5} fill={PEAK} stroke="#fff" strokeWidth={2} />}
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
          {upper !== null && (
            <span>
              Upper limit: {formatLimit(sensor, upper)}
              {unit}
            </span>
          )}
          {upper !== null && lower !== null && <span aria-hidden="true"> · </span>}
          {lower !== null && (
            <span>
              Lower limit: {formatLimit(sensor, lower)}
              {unit}
            </span>
          )}
        </p>
      </div>
      <p className="mt-2 text-xs text-muted">
        The line is the average of each {bucketLabel(series.bucketSeconds)}. The light band runs from the lowest to the highest reading.
        Gaps mean the device sent no data.
        {peak && ' The orange dot is the reading furthest past a limit.'}
      </p>
    </>
  );
}
