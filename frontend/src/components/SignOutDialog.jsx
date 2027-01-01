import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Message from './Message';
import { btnPrimary, btnSecondary } from './buttons';
import { useAuth } from '../auth/useAuth';

// "Sign out?" confirmation. Cancel has the focus when it opens, so Enter or a stray tap does not sign anyone out.
// Escape, Cancel and a tap outside the card close it, and the focus goes back to the button that opened it.
export default function SignOutDialog({ onClose }) {
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef(null);
  const confirm = useRef(null);
  const opener = useRef(document.activeElement);

  useEffect(() => {
    const previous = opener.current;
    if (cancel.current) cancel.current.focus();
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
      // Keep Tab inside the two buttons
      if (event.key === 'Tab') {
        // DOM order is Sign out, then Cancel
        const first = confirm.current;
        const last = cancel.current;
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  // The button was disabled while it was busy, which drops the focus: give it back for another try
  useEffect(() => {
    if (error && confirm.current) confirm.current.focus();
  }, [error]);

  async function handleConfirm() {
    setBusy(true);
    setError('');
    try {
      await logout();
    } catch (err) {
      setError(
        err.status
          ? 'You’re not signed out yet, try again in a moment.'
          : 'You’re not signed out yet, check your connection.'
      );
    } finally {
      setBusy(false);
    }
  }

  // Drawn on the page body, so no menu panel or header can sit on top of it
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="signout-title"
        aria-describedby="signout-text"
        className="w-full max-w-sm rounded-[20px] border border-line bg-white p-5 shadow-lg sm:p-6"
      >
        <h2 id="signout-title" className="font-display text-xl text-ink">
          Sign out?
        </h2>
        <p id="signout-text" className="mt-2 text-sm leading-5 text-muted">
          You’ll need to sign in again to see your readings.
        </p>
        {error && <Message className="mt-4">{error}</Message>}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse">
          <button ref={confirm} type="button" onClick={handleConfirm} disabled={busy} className={`${btnPrimary} w-full sm:w-auto`}>
            {busy ? 'Signing out...' : 'Sign out'}
          </button>
          <button ref={cancel} type="button" onClick={onClose} disabled={busy} className={`${btnSecondary} w-full sm:w-auto`}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
