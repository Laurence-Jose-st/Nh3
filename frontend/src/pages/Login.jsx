import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { emailProblem } from '../lib/email';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

const ERROR_ID = 'login-error';

export default function Login() {
  usePageTitle('Sign in');
  const { login } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(false); // "Stay signed in on this device", off unless chosen
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null); // { title, message, credentials }
  const [submitting, setSubmitting] = useState(false);

  const notice = location.state && location.state.message;

  async function handleSubmit(event) {
    event.preventDefault();

    if (!email.trim() || !password) {
      setError({ title: 'Missing details', message: 'Enter your email and password.', credentials: false });
      return;
    }
    const problem = emailProblem(email);
    if (problem) {
      setError({ title: 'Check your email', message: problem, credentials: false });
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      // On success the route guard moves the user on to the app
      await login(email.trim(), password, remember);
    } catch (err) {
      const wrongCredentials = err.status === 401;
      setError({
        title: 'Sign-in failed',
        message: wrongCredentials
          ? 'The email or password is incorrect. Check both and try again.'
          : err.status
            ? err.message // for example "Too many attempts. Please try again later."
            : 'We couldn’t reach the server. Check your connection and try again.',
        credentials: wrongCredentials,
      });
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      privacyLink
      title="Sign in"
      subtitle="Access your readings, alerts and connected devices."
      footer={
        <>
          New here?{' '}
          <Link to="/signup" className={authLink}>
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {notice && <Message type="info">{notice}</Message>}
        {error && (
          <Message id={ERROR_ID} title={error.title}>
            {error.message}
          </Message>
        )}
        <AuthField
          label="Email"
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Enter your email"
          invalid={Boolean(error && error.credentials)}
          describedBy={error ? ERROR_ID : undefined}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <AuthField
          label="Password"
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          invalid={Boolean(error && error.credentials)}
          describedBy={error ? ERROR_ID : undefined}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          <label htmlFor="remember" className="flex min-h-11 cursor-pointer items-center gap-2 text-ink">
            <input
              id="remember"
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
              className="h-5 w-5 shrink-0 cursor-pointer rounded border-field accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            Stay signed in on this device
          </label>
          <Link to="/forgot-password" className={`${authLink} inline-flex min-h-11 items-center`}>
            Forgot password?
          </Link>
        </div>
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Signing in...' : error ? 'Try again' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
}
