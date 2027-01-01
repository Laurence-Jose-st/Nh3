import { useEffect, useState } from 'react';
import MaskedEmail from './MaskedEmail';
import Message from './Message';
import { api } from '../lib/api';
import { useAuth } from '../auth/useAuth';

const COOLDOWN_MS = 60 * 1000; // the backend allows one email a minute

// Shown at the top of every signed-in page while the email address is not verified.
// It explains what is blocked (adding a device) and lets the person ask for a new link.
export default function VerifyBanner() {
  const { user, reloadUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [showEmail, setShowEmail] = useState(false); // hidden until the eye button is pressed, as on the Profile page

  // The link may be opened in another tab or on a phone: check again when the person comes back here
  useEffect(() => {
    if (!reloadUser) return undefined;
    const onFocus = () => reloadUser();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reloadUser]);

  // The button works again after a minute
  useEffect(() => {
    if (!sent) return undefined;
    const timer = setTimeout(() => setSent(false), COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  async function resend() {
    setBusy(true);
    setError('');
    try {
      const data = await api('/api/auth/resend-verification', { method: 'POST' });
      if (data && data.alreadyVerified && reloadUser) reloadUser();
      else setSent(true);
    } catch (err) {
      setError(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
    }
    setBusy(false);
  }

  const address = (
    <MaskedEmail email={user.email} shown={showEmail} onToggle={() => setShowEmail((v) => !v)} className="max-w-full align-bottom font-semibold" />
  );

  return (
    <Message type="warning" title="Verify your email" className="mb-4 sm:mb-6">
      <p>
        {sent ? (
          <>
            We sent a new link to {address}. Check your inbox and
            Spam folder.
          </>
        ) : (
          <>
            Open the link we sent to {address} to confirm your
            address. Until then you can’t add a device.
          </>
        )}
      </p>
      {error && <p className="mt-1 font-semibold">{error}</p>}
      <button
        type="button"
        onClick={resend}
        disabled={busy || sent}
        className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60"
      >
        {busy ? 'Sending...' : sent ? 'Email sent' : 'Resend email'}
      </button>
    </Message>
  );
}
