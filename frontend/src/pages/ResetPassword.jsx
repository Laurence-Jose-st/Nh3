import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { api } from '../lib/api';
import { PASSWORD_HINT, passwordProblem } from '../lib/password';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

// The page the link in the reset email opens: choose a new password.
// The backend signs every device out when it changes, so this browser forgets its session too.
export default function ResetPassword() {
  usePageTitle('Reset password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { clearSession } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [linkBroken, setLinkBroken] = useState(!token);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBanner('');
    const errors = {};
    const problem = passwordProblem(password);
    if (problem) errors.next = problem;
    else if (password !== confirm) errors.confirm = 'Passwords don’t match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword: password },
        auth: false,
      });
      if (clearSession) clearSession();
      setDone(true);
    } catch (err) {
      if (err.status === 400) setLinkBroken(true); // the password was checked above, so the link is the problem
      else setBanner(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <AuthLayout title="Reset password">
        <div className="space-y-4">
          <Message type="success" title="Password updated">
            Your password was changed and you were signed out everywhere. Sign in with the new password.
          </Message>
          <Link to="/login" className={authButton}>
            Go to sign in
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (linkBroken) {
    return (
      <AuthLayout title="Reset password">
        <div className="space-y-4">
          <Message title="This link doesn’t work">
            The link has expired, was already used, or is not complete. Ask for a new one.
          </Message>
          <Link to="/forgot-password" className={authButton}>
            Send a new link
          </Link>
          <p className="text-center text-sm text-muted">
            <Link to="/login" className={authLink}>
              Back to sign in
            </Link>
          </p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset password" subtitle="Choose a new password for your account.">
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {banner && <Message title="Couldn’t update the password">{banner}</Message>}
        <AuthField
          label="New password"
          id="new"
          type="password"
          revealable
          autoComplete="new-password"
          placeholder="Enter new password"
          hint={fieldErrors.next ? undefined : PASSWORD_HINT}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fieldErrors.next}
        />
        <AuthField
          label="Confirm new password"
          id="confirm"
          type="password"
          revealable
          autoComplete="new-password"
          placeholder="Re-enter new password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          error={fieldErrors.confirm}
        />
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Saving...' : 'Update password'}
        </button>
      </form>
    </AuthLayout>
  );
}
