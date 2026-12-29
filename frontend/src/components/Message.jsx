// The one message box used on every page: errors, warnings, notes and "saved" confirmations.
// Errors are announced right away (role="alert"); the others politely (role="status").
// Look from the Sign in error design: an outlined icon, a bold title, then the text.
const STYLES = {
  error: { box: 'bg-danger-bg text-danger-text', title: 'text-danger-title', icon: 'alert' },
  warning: { box: 'bg-warn-bg text-warn-text', title: 'text-warn-text', icon: 'alert' },
  success: { box: 'bg-ok-bg text-ok-text', title: 'text-ok-text', icon: 'check' },
  neutral: { box: 'bg-neutral-bg text-neutral-text', title: 'text-ink', icon: 'wifioff' },
  info: { box: 'bg-brand-soft text-brand-ink', title: 'text-brand-ink', icon: 'info' },
};

const ICONS = {
  alert: (
    <>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m8 12.5 2.8 2.8L16 9.5" />
    </>
  ),
  wifioff: (
    <>
      <path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8a15 15 0 0 0-10-3.8M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.8-1.9M2 2l20 20" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4.5M12 8h.01" />
    </>
  ),
};

export default function Message({ type = 'error', title, id, className = '', children }) {
  const style = STYLES[type] || STYLES.error;
  return (
    <div
      id={id}
      role={type === 'error' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-[14px] px-4 py-3.5 text-sm leading-5 ${style.box} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="mt-px h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ICONS[style.icon]}
      </svg>
      <div className="min-w-0">
        {title && <p className={`font-semibold ${style.title}`}>{title}</p>}
        <div className={title ? 'mt-0.5' : ''}>{children}</div>
      </div>
    </div>
  );
}
