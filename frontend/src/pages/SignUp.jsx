import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { emailProblem } from '../lib/email';
import { PASSWORD_HINT, passwordProblem } from '../lib/password';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

const ERROR_ID = 'signup-error';

export default function SignUp() {
  usePageTitle('Create account');
  const { signup } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState(''); // set once the account is created: shows "Check your email"

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const emailIssue = emailProblem(email);
    if (emailIssue) return setError(emailIssue);
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) {
      return setError('Passwords do not match.');
    }

    setSubmitting(true);
    try {
      // Creates the account and emails a verification link
      const data = await signup(email.trim(), password);
      setSentTo((data && data.email) || email.trim().toLowerCase());
    } catch (err) {
      setError(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" subtitle="Your account is almost ready.">
        <div className="space-y-4">
          <Message type="success" title="Verification link sent">
            We sent a link to <span className="break-words font-semibold">{sentTo}</span>. Open it to confirm your
            address. The link works for 24 hours.
          </Message>
          <p className="text-sm leading-5 text-muted">
            Don’t see it? Check your Spam folder. You can sign in now and ask for a new link from the page banner.
          </p>
          <Link to="/login" className={authButton}>
            Go to sign in
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      privacyLink
      title="Create an Account"
      subtitle="Set up your account to monitor devices and receive sensor alerts."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className={authLink}>
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <AuthField
          label="Email"
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Enter your email"
          hint="We’ll send a link to confirm this address."
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <AuthField
          label="Password"
          id="password"
          type="password"
          autoComplete="new-password"
          placeholder="Enter your password"
          hint={PASSWORD_HINT}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <AuthField
          label="Confirm password"
          id="confirm"
          type="password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          describedBy={error ? ERROR_ID : undefined}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        {error && (
          <Message id={ERROR_ID} title="Couldn’t create your account">
            {error}
          </Message>
        )}
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Creating account...' : 'Create an account'}
        </button>
      </form>
    </AuthLayout>
  );
}
