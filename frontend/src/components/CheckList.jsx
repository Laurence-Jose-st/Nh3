// Look of the pill at the right of each check
const LOOK = {
  pass: { pill: 'bg-ok-bg text-ok-text', word: 'Passed' },
  warning: { pill: 'bg-warn-bg text-warn-text', word: 'Warning' },
  fail: { pill: 'bg-crit-bg text-crit-text', word: 'Failed' },
  skipped: { pill: 'bg-neutral-bg text-neutral-text', word: 'Skipped' },
  pending: { pill: 'bg-neutral-bg text-neutral-text', word: 'Pending' },
};

export const PENDING_CHECKS = [
  { id: 'code', label: 'Device code is valid', status: 'pending' },
  { id: 'online', label: 'Device is online', status: 'pending' },
  { id: 'readings', label: 'Readings and settings are correct', status: 'pending' },
];

// The diagnostic checklist: one row per check, its result as a pill on the right,
// the message and the hint under the name.
export default function CheckList({ checks }) {
  return (
    <ul className="divide-y divide-line">
      {checks.map((check) => {
        const look = LOOK[check.status] || LOOK.skipped;
        return (
          <li key={check.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{check.label}</p>
              {check.message && <p className="mt-0.5 text-sm text-muted">{check.message}</p>}
              {check.hint && check.status !== 'pass' && (
                <p className="mt-1 text-sm font-medium text-ink">{check.hint}</p>
              )}
            </div>
            <span className={`inline-flex h-[26px] shrink-0 items-center rounded-full px-3 text-[13px] font-semibold ${look.pill}`}>
              {look.word}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
