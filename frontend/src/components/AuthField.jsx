import { useState } from 'react';
import Icon from './Icon';

// Text input of the auth pages. The input text is 16px so iPhones do not zoom in when it is tapped.
// revealable = a password field with an eye button that shows or hides what was typed.
// error = a short red message under the field (the field gets the red border too).
export default function AuthField({
  label,
  id,
  hint,
  error,
  revealable = false,
  invalid = false,
  describedBy,
  ...inputProps
}) {
  const [shown, setShown] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const described = [hintId, errorId, describedBy].filter(Boolean).join(' ') || undefined;
  const bad = invalid || Boolean(error);
  const { type, ...rest } = inputProps;
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-ink">
        {label}
      </label>
      <div className="relative mt-2">
        <input
          id={id}
          type={revealable && shown ? 'text' : type}
          aria-invalid={bad ? 'true' : undefined}
          aria-describedby={described}
          className={`block h-11 w-full rounded-[10px] border bg-white text-base text-ink sm:text-sm placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/25 ${
            revealable ? 'pl-3.5 pr-12' : 'px-3.5'
          } ${bad ? 'border-danger-border focus:border-danger-border' : 'border-field focus:border-brand'}`}
          {...rest}
        />
        {revealable && (
          <button
            type="button"
            aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            aria-pressed={shown}
            onClick={() => setShown((value) => !value)}
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-[10px] text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
          >
            <Icon name={shown ? 'eyeoff' : 'eye'} className="h-5 w-5" />
          </button>
        )}
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
