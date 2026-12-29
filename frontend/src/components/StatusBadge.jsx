// Online / Offline pill (same shape as the pills in the "UI components" frame)
export default function StatusBadge({ online }) {
  return online ? (
    <span className="inline-flex h-[26px] items-center rounded-full bg-ok-bg px-3 text-[13px] font-semibold text-ok-text">
      Online
    </span>
  ) : (
    <span className="inline-flex h-[26px] items-center rounded-full bg-neutral-bg px-3 text-[13px] font-semibold text-neutral-text">
      Offline
    </span>
  );
}
