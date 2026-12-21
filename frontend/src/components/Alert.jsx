const STYLES = {
  error: 'border-red-200 bg-red-50 text-red-700',
  info: 'border-teal-200 bg-teal-50 text-teal-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
};

export default function Alert({ type = 'error', children }) {
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`rounded-lg border px-3 py-2 text-sm ${STYLES[type] || STYLES.error}`}
    >
      {children}
    </div>
  );
}
