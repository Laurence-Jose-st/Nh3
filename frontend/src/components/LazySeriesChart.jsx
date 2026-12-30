import { Component, lazy, Suspense } from 'react';
import Message from './Message';
import { ChartSkeleton } from './Skeleton';

// The chart library is the biggest part of the app, so it is downloaded only when a chart is about to be
// drawn (the Dashboard and History pages), not on the Sign in page or any other page.
const SeriesChart = lazy(() => import('./SeriesChart'));

// If the chart file cannot be downloaded (the connection dropped, or a new version of the site was
// published while this page was open), show a message with a way to try again instead of a blank card.
class ChartLoadBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('The chart could not be loaded:', error && error.message);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="space-y-3">
        <Message>The chart could not be loaded. Check your connection and try again.</Message>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-11 items-center justify-center rounded-xl border border-line bg-white px-5 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Reload the page
        </button>
      </div>
    );
  }
}

// Same props as SeriesChart. The grey placeholder has the chart's size, so the page does not jump.
export default function LazySeriesChart(props) {
  return (
    <ChartLoadBoundary>
      <Suspense fallback={<ChartSkeleton />}>
        <SeriesChart {...props} />
      </Suspense>
    </ChartLoadBoundary>
  );
}
