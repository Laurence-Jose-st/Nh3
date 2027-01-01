import Icon from './Icon';
import { maskEmail } from '../lib/email';

// The email address hidden by default (la••••••07@gmail.com) with an eye button to show it.
// shown / onToggle come from the page, so one button state can drive every place the address appears.
export default function MaskedEmail({ email, shown, onToggle, className = '' }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      <span className="min-w-0 break-all">{shown ? email : maskEmail(email)}</span>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={shown}
        aria-label={shown ? 'Hide email address' : 'Show email address'}
        className="-my-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <Icon name={shown ? 'eyeoff' : 'eye'} className="h-[18px] w-[18px]" />
      </button>
    </span>
  );
}
