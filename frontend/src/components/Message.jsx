// The one message box used on every page: errors, warnings, notes and "saved" confirmations.
// Errors are announced right away (role="alert"); the others politely (role="status").
const STYLES = {
  error: { box: 'bg-danger-bg text-danger-text', title: 'text-danger-title' },
  warning: { box: 'bg-warn-bg text-warn-text', title: 'text-warn-text' },
  success: { box: 'bg-ok-bg text-ok-text', title: 'text-ok-text' },
  info: { box: 'bg-brand/10 text-ink', title: 'text-ink' },
};

export default function Message({ type = 'error', title, id, className = '', children }) {
  const style = STYLES[type] || STYLES.error;
  return (
    <div
      id={id}
      role={type === 'error' ? 'alert' : 'status'}
      className={`rounded-[9px] px-3.5 py-3 text-[13px] leading-snug ${style.box} ${className}`}
    >
      {title && <p className={`font-bold ${style.title}`}>{title}</p>}
      <div className={title ? 'mt-0.5' : ''}>{children}</div>
    </div>
  );
}
