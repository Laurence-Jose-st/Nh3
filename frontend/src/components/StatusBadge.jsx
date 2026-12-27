export default function StatusBadge({ online }) {
  return online ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok-text">
      <span className="h-1.5 w-1.5 rounded-full bg-ok-text" aria-hidden="true" />
      Online
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-line px-2.5 py-1 text-xs font-semibold text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-muted" aria-hidden="true" />
      Offline
    </span>
  );
}
