// hideLabel keeps the label for screen readers only (used where a table header already shows it)
export default function Field({ label, id, hint, hideLabel = false, labelClass = '', inputClass = '', invalid = false, describedBy, ...inputProps }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : `block text-[13px] font-semibold text-ink ${labelClass}`}>
        {label}
      </label>
      <input
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy || (hint ? `${id}-hint` : undefined)}
        className={`${hideLabel ? '' : 'mt-2 '}${inputClass} block min-h-11 w-full min-w-0 rounded-[10px] border bg-white px-3.5 py-2 text-base text-ink focus:outline-none focus:ring-2 sm:text-sm ${
          invalid
            ? 'border-danger-border focus:border-danger-border focus:ring-danger-border/30'
            : 'border-field focus:border-brand focus:ring-brand/30'
        }`}
        {...inputProps}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
