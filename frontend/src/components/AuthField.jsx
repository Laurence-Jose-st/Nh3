// Text input of the auth pages. The input text is 16px so iPhones do not zoom in when it is tapped.
export default function AuthField({ label, id, hint, invalid = false, describedBy, ...inputProps }) {
  const hintId = hint ? `${id}-hint` : undefined;
  const described = [hintId, describedBy].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={described}
        className={`mt-2 block h-11 w-full rounded-[10px] border bg-white px-3.5 text-base text-ink sm:text-sm placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/25 ${
          invalid ? 'border-danger-border focus:border-danger-border' : 'border-line focus:border-brand'
        }`}
        {...inputProps}
      />
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
