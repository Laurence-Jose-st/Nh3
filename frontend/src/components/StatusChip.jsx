import { STATUS } from '../lib/limits';

// Text as well as color, so the status is clear without seeing the color
export default function StatusChip({ status }) {
  const look = STATUS[status];
  if (!look) return null;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${look.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${look.dot}`} aria-hidden="true" />
      {look.label}
    </span>
  );
}
