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
      await login(email.trim(), password);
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
        <p className="text-right text-sm">
          <Link to="/forgot-password" className={authLink}>
            Forgot password?
          </Link>
        </p>
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Signing in...' : error ? 'Try again' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
}
