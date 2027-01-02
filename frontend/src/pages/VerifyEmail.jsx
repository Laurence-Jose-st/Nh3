import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthField from '../components/AuthField';
import AuthLayout from '../components/AuthLayout';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { api } from '../lib/api';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

const SUBTITLES = {
  checking: 'Checking your link...',
  password: 'Enter the password of this account to confirm your address.',
};

// The page the link in the verification email opens. Open to everyone: someone signed in as that account on this
// browser is verified at once; anyone else enters the password of the account first. That way a person whose
// address was used by a stranger does not confirm the stranger's account by clicking the link.
export default function VerifyEmail() {
  usePageTitle('Verify email');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { user, status, reloadUser } = useAuth();
  const [state, setState] = useState(token ? 'checking' : 'invalid'); // checking | password | done | invalid | failed
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const started = useRef(false);

  const verify = useCallback(
    async (typed) => {
      try {
        await api('/api/auth/verify-email', { method: 'POST', body: { token, password: typed } });
        setState('done');
        if (user) reloadUser(); // a signed-in user loses the "Verify your email" banner at once
      } catch (err) {
        if (err.code === 'password_required') {
          setState('password');
        } else if (err.code === 'wrong_password') {
          setFieldError('The password is incorrect. Try again.');
        } else if (err.status === 400) {
          setState('invalid');
          setMessage(err.message);
        } else {
          // With the form open it stays open, so the person can try again
          if (typed === undefined) setState('failed');
          setMessage(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
        }
      }
    },
    [token, user, reloadUser]
  );

  useEffect(() => {
    // Wait until we know who is signed in here, so the request can say so
    if (!token || status === 'loading' || status === 'waking' || started.current) return;
    started.current = true; // one request only, even when React runs the effect twice in development
    verify();
  }, [token, status, verify]);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage('');
    setFieldError(password ? '' : 'Enter your password.');
    if (!password) return;
    setSubmitting(true);
    await verify(password);
    setSubmitting(false);
  }

  const next = user ? { to: '/dashboard', label: 'Go to Dashboard' } : { to: '/login', label: 'Go to sign in' };

  return (
    <AuthLayout homeTo={user ? '/dashboard' : '/'} title="Verify email" subtitle={SUBTITLES[state]}>
      <div className="space-y-4">
        {state === 'checking' && (
          <p className="text-sm text-muted">
            {status === 'waking' ? 'Waking up the server. This can take up to a minute.' : 'One moment.'}
          </p>
        )}
        {state === 'password' && (
          <>
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {message && <Message title="Couldn’t verify your email">{message}</Message>}
              <AuthField
                label="Password"
                id="password"
                type="password"
                revealable
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={fieldError}
              />
              <button type="submit" disabled={submitting} className={authButton}>
                {submitting ? 'Verifying...' : 'Verify email'}
              </button>
            </form>
            <p className="text-sm leading-5 text-muted">
              Didn’t create this account, or forgot the password?{' '}
              <Link to="/forgot-password" className={authLink}>
                Choose a new password
              </Link>{' '}
              with a link sent to your email. That also confirms your address, and nobody else can use the old password.
            </p>
          </>
        )}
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
