import Icon from './Icon';

// Grey placeholder shapes shown while data loads. They keep the page layout steady, so nothing jumps
// when the real content arrives. The pulse is switched off for people who ask for less motion.

export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`rounded-md bg-line motion-safe:animate-pulse ${className}`} />;
}

// Wraps placeholders so screen readers hear one short message instead of silence
export function Loading({ label, className = '', children }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}...</span>
      {children}
    </div>
  );
}

const CARD = 'rounded-[20px] border border-line bg-white';

// A card with a title bar and a few lines
export function CardSkeleton({ lines = 3, className = '' }) {
  return (
    <div aria-hidden="true" className={`${CARD} p-4 sm:p-6 ${className}`}>
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-3 h-4 w-3/4" />
      <div className="mt-5 space-y-3">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

// What the Dashboard shows until the first readings arrive
export function ReadingsSkeleton() {
  return (
    <Loading label="Loading readings">
      <div aria-hidden="true" className={`${CARD} px-5 py-8 text-center sm:px-8`}>
        <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
          <Icon name="trend" className="h-5 w-5" />
        </span>
        <p className="mt-3 font-display text-xl font-semibold text-ink">Loading readings</p>
        <p className="mt-2 text-sm text-muted">Fetching the latest sensor readings.</p>
        <div className="mt-5 grid grid-cols-3 gap-2">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-3 rounded-full bg-brand-soft motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    </Loading>
  );
}

// Inside a chart card
export function ChartSkeleton({ label = 'Loading chart' }) {
  return (
    <Loading label={label}>
      <Skeleton className="h-56 w-full sm:h-64" />
    </Loading>
  );
}

// Inside the alerts card
export function AlertsSkeleton() {
  return (
    <Loading label="Loading alerts" className="space-y-3">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </Loading>
  );
}

// Rows of a table
export function TableSkeleton({ rows = 5, label = 'Loading readings' }) {
  return (
    <Loading label={label} className="space-y-3 px-4 pb-6 sm:px-6">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </Loading>
  );
}

// The sensor rows of the thresholds card: a name and two fields per row
export function FieldRowsSkeleton({ rows = 5, label = 'Loading limits' }) {
  return (
    <Loading label={label} className="mt-5 space-y-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <Skeleton className="h-6 w-44" />
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
            <Skeleton className="h-[46px] rounded-[9px]" />
            <Skeleton className="h-[46px] rounded-[9px]" />
          </div>
        </div>
      ))}
    </Loading>
  );
}

// Page-wide placeholder while the app checks who is signed in
export function PageSkeleton() {
  return (
    <Loading label="Loading" className="min-h-dvh bg-canvas">
      <div aria-hidden="true" className="flex h-16 items-center border-b border-line bg-white px-4 sm:px-6 lg:px-8">
        <Skeleton className="h-9 w-9 rounded-[10px]" />
        <Skeleton className="ml-3 h-5 w-28" />
      </div>
      <div aria-hidden="true" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-3 h-10 w-56" />
        </div>
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </Loading>
  );
}
