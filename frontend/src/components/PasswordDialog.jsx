import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import Message from './Message';
import { btnPrimary, btnSecondary } from './buttons';
import { api } from '../lib/api';
import { maskEmail } from '../lib/email';

// Opens from "Change" on the Profile page (only when the email is verified).
// Two ways to a new password: a link sent to the verified email (it opens the Reset password page), or the
// form that asks for the current password. Nothing is sent until the person chooses "Email me a link".
export default function PasswordDialog({ email, onClose }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null);
  const opener = useRef(document.activeElement);

  useEffect(() => {
    const previous = opener.current;
    if (box.current) box.current.focus();
    return () => {
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onClose();
      }
      // Keep Tab inside the box
      if (event.key === 'Tab' && box.current) {
        const items = [...box.current.querySelectorAll('button:not([disabled]), a[href]')];
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === box.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function sendLink() {
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/password-link', { method: 'POST' });
      setSent(true);
    } catch (err) {
      setError(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
    }
    setBusy(false);
  }

  const masked = <span className="inline-block max-w-full break-all align-bottom font-semibold text-ink">{maskEmail(email)}</span>;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-title"
        aria-describedby="password-text"
        className="w-full max-w-sm rounded-[20px] border border-line bg-white p-5 shadow-lg focus:outline-none sm:p-6"
      >
        {sent ? (
          <>
            <h2 id="password-title" className="font-display text-xl text-ink">
              Check your inbox
            </h2>
            <p id="password-text" className="mt-2 text-sm leading-5 text-muted">
              We sent a link to {masked}. Open it to choose a new password. You will be signed out on all devices.
              Look in Spam if you don’t see it.
            </p>
            <div className="mt-5">
              <button type="button" onClick={onClose} className={`${btnPrimary} w-full`}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="password-title" className="font-display text-xl text-ink">
              Change your password
            </h2>
            <p id="password-text" className="mt-2 text-sm leading-5 text-muted">
              We can email a link to {masked} so you can choose a new password. You will be signed out on all devices
              when you use it.
            </p>
            {error && <Message className="mt-4">{error}</Message>}
            <div className="mt-5 flex flex-col gap-3">
              <button type="button" onClick={sendLink} disabled={busy} className={`${btnPrimary} w-full`}>
                {busy ? 'Sending...' : 'Email me a link'}
              </button>
              <Link to="/change-password" onClick={onClose} className={`${btnSecondary} w-full`}>
                Use my current password
              </Link>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="inline-flex min-h-11 items-center justify-center font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
