import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

const ERROR_ID = 'login-error';

export default function Login() {
  usePageTitle('Sign in');
  const { login } = useAuth();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null); // { title, message, credentials }
  const [submitting, setSubmitting] = useState(false);

  const notice = location.state && location.state.message;

  async function handleSubmit(event) {
    event.preventDefault();

    if (!username.trim() || !password) {
      setError({ title: 'Missing details', message: 'Enter your username and password.', credentials: false });
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      // On success the route guard moves the user on to the app
      await login(username.trim(), password);
    } catch (err) {
      const wrongCredentials = err.status === 401;
      setError({
        title: 'Sign-in failed',
        message: wrongCredentials
          ? 'The username or password is incorrect. Check both and try again.'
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
          label="Username"
          id="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Enter your username"
          invalid={Boolean(error && error.credentials)}
          describedBy={error ? ERROR_ID : undefined}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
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
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Signing in...' : error ? 'Try again' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
}
