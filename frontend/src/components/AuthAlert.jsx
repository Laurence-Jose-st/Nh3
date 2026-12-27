// Message box of the auth pages: a bold title and a short explanation
export default function AuthAlert({ type = 'error', title, id, children }) {
  const isError = type === 'error';
  return (
    <div
      id={id}
      role={isError ? 'alert' : 'status'}
      className={`rounded-[9px] px-3.5 py-3 text-[13px] leading-snug ${
        isError ? 'bg-danger-bg text-danger-text' : 'bg-brand/10 text-ink'
      }`}
    >
      {title && <p className={`font-bold ${isError ? 'text-danger-title' : ''}`}>{title}</p>}
      <p className={title ? 'mt-0.5' : ''}>{children}</p>
    </div>
  );
}
