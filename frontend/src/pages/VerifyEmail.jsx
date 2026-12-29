import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { api } from '../lib/api';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

// The page the link in the verification email opens. It sends the token to the backend once.
// Open to everyone: the person may or may not be signed in on this browser.
export default function VerifyEmail() {
  usePageTitle('Verify email');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { user, reloadUser } = useAuth();
  const [state, setState] = useState(token ? 'checking' : 'invalid'); // checking | done | invalid | failed
  const [message, setMessage] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // one request only, even when React runs the effect twice in development
    api('/api/auth/verify-email', { method: 'POST', body: { token }, auth: false })
      .then(() => {
        setState('done');
        if (reloadUser) reloadUser(); // a signed-in user loses the "Verify your email" banner at once
      })
      .catch((err) => {
        if (err.status === 400) {
          setState('invalid');
          setMessage(err.message);
        } else {
          setState('failed');
          setMessage(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
        }
      });
  }, [token, reloadUser]);

  const next = user ? { to: '/dashboard', label: 'Go to Dashboard' } : { to: '/login', label: 'Go to sign in' };

  return (
    <AuthLayout
      homeTo={user ? '/dashboard' : '/'}
      title="Verify email"
      subtitle={state === 'checking' ? 'Checking your link...' : undefined}
    >
      <div className="space-y-4">
        {state === 'checking' && <p className="text-sm text-muted">One moment.</p>}
        {state === 'done' && (
          <>
            <Message type="success" title="Email verified">
              Your address is confirmed. You can now add a device.
            </Message>
            <Link to={next.to} className={authButton}>
              {next.label}
            </Link>
          </>
        )}
        {state === 'invalid' && (
          <>
            <Message title="This link doesn’t work">
              {message || 'The link is not valid.'} Sign in and use the “Resend email” button to get a new one.
            </Message>
            <Link to={next.to} className={authButton}>
              {next.label}
            </Link>
          </>
        )}
        {state === 'failed' && (
          <>
            <Message title="Couldn’t verify your email">{message}</Message>
            <p className="text-center text-sm text-muted">
              Reload the page to try again, or{' '}
              <Link to={next.to} className={authLink}>
                {next.label.toLowerCase()}
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
