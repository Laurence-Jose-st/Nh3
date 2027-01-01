// @vitest-environment jsdom
// The chart draws averages. A short spike must stay visible all the same.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import SeriesChart from '../src/components/SeriesChart';

// jsdom has no layout, so the chart is told how large it is
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(300);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const MINUTE = 60 * 1000;
const START = Date.UTC(2026, 11, 29, 8);
// Points of 15 minutes, as [average, lowest, highest]; null = the device sent nothing
const series = (...points) => ({
  bucketSeconds: 900,
  from: new Date(START).toISOString(),
  to: new Date(START + points.length * 15 * MINUTE - 1).toISOString(),
  starts: points.map((p, i) => new Date(START + i * 15 * MINUTE).toISOString()),
  points: points.flatMap((p, i) => (p ? [{ t: new Date(START + i * 15 * MINUTE).toISOString(), avg: p[0], min: p[1], max: p[2] }] : [])),
});
const draw = (data, limit) => render(<SeriesChart series={data} sensor="ammonia" tickKey="24h" limit={limit} label="Ammonia" />).container;
const peak = (chart) => chart.querySelector('circle[fill="#b45309"]');
const at = (element, name) => Number(element.getAttribute(name));
// Height on the screen of a dashed limit line (a smaller number is higher up)
const limitLine = (chart) => at(chart.querySelector('.recharts-reference-line line'), 'y1');
const CALM = [0.1, 0.1, 0.1];

test('one reading above the limit gets the orange dot, above the limit line, even when the average is fine', () => {
  const chart = draw(series(CALM, [0.11, 0.1, 1.2], CALM, CALM), { min: null, max: 0.5 });
  const dot = peak(chart);
  expect(dot).not.toBeNull();
  expect(at(dot, 'cy')).toBeLessThan(limitLine(chart));
  expect(at(dot, 'cy')).toBeGreaterThan(0); // and inside the chart
  screen.getByText(/orange dot is the reading furthest past a limit/);
});

test('the same for one reading below the lower limit', () => {
  const chart = draw(series(CALM, [0.1, 0.01, 0.1], CALM), { min: 0.05, max: null });
  expect(at(peak(chart), 'cy')).toBeGreaterThan(limitLine(chart));
});

test('the dot is on the worst reading, not on the worst average', () => {
  const chart = draw(series([0.7, 0.6, 0.8], CALM, [0.2, 0.1, 1.2], CALM), { min: null, max: 0.5 });
  expect(at(peak(chart), 'cx')).toBeGreaterThan(200); // the third point, not the first
});

test('the first point starts just before the chart does, and can still have the dot', () => {
  const data = series([0.11, 0.1, 1.2], CALM, CALM);
  const chart = draw({ ...data, from: new Date(START + 7 * MINUTE).toISOString() }, { min: null, max: 0.5 });
  const dot = peak(chart);
  expect(dot).not.toBeNull();
  expect(at(dot, 'cx')).toBeCloseTo(at(chart.querySelector('.recharts-reference-line line'), 'x1')); // at the left edge
});

test('readings within the limits get no orange dot, and the text does not mention one', () => {
  const chart = draw(series(CALM, [0.2, 0.1, 0.5], CALM), { min: 0, max: 0.5 });
  expect(peak(chart)).toBeNull();
  expect(screen.queryByText(/orange dot/)).toBeNull();
});

test('a band shows the lowest and highest readings, also without limits, and breaks at gaps', () => {
  const chart = draw(series(CALM, [0.11, 0.1, 1.2], CALM, null, CALM, CALM));
  const band = chart.querySelector('.range-band path');
  expect(band).not.toBeNull();
  expect(band.getAttribute('d').match(/M/g)).toHaveLength(2); // one piece on each side of the gap
  screen.getByText(/band runs from the lowest to the highest reading/);
});
