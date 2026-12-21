const LOOK = {
  pass: { box: 'bg-teal-100 text-teal-700', symbol: '✓', word: 'Passed' },
  warning: { box: 'bg-amber-100 text-amber-700', symbol: '!', word: 'Warning' },
  fail: { box: 'bg-red-100 text-red-700', symbol: '✕', word: 'Failed' },
  skipped: { box: 'bg-slate-100 text-slate-400', symbol: '–', word: 'Skipped' },
};

export const PENDING_CHECKS = [
  { id: 'code', label: 'Device code is valid', status: 'pending' },
  { id: 'online', label: 'Device is online', status: 'pending' },
  { id: 'readings', label: 'Readings and settings are correct', status: 'pending' },
];

function Icon({ status }) {
  if (status === 'pending') {
    return (
      <span
        className="mt-0.5 h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600"
        aria-hidden="true"
      />
    );
  }
  const look = LOOK[status] || LOOK.skipped;
  return (
    <span
      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${look.box}`}
      aria-hidden="true"
    >
      {look.symbol}
    </span>
  );
}

export default function CheckList({ checks }) {
  return (
    <ul className="space-y-3">
      {checks.map((check) => (
        <li key={check.id} className="flex gap-3 rounded-lg border border-slate-200 p-3">
          <Icon status={check.status} />
          <div className="min-w-0">
            <p className="font-medium text-slate-900">
              {check.label}
              <span className="sr-only">
                : {check.status === 'pending' ? 'Checking' : (LOOK[check.status] || LOOK.skipped).word}
              </span>
            </p>
            {check.message && <p className="mt-0.5 text-sm text-slate-600">{check.message}</p>}
            {check.hint && check.status !== 'pass' && (
              <p className="mt-1 text-sm font-medium text-slate-800">{check.hint}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
