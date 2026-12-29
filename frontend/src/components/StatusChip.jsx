import { STATUS } from '../lib/limits';

// Text as well as color, so the status is clear without seeing the color
export default function StatusChip({ status }) {
  const look = STATUS[status];
  if (!look) return null;
  return (
    <span className={`inline-flex h-[26px] shrink-0 items-center rounded-full px-3 text-[13px] font-semibold ${look.chip}`}>
      {look.label}
    </span>
  );
}
