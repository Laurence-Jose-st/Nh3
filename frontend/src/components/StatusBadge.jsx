export default function StatusBadge({ online }) {
  return online ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
      <span className="h-2 w-2 rounded-full bg-teal-500" aria-hidden="true" />
      Online
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
      <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
      Offline
    </span>
  );
}
