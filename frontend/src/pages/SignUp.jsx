import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLink } from '../components/authStyles';
import { PASSWORD_HINT, passwordProblem } from '../lib/password';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;
const ERROR_ID = 'signup-error';

export default function SignUp() {
  usePageTitle('Create account');
  const { signup } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!USERNAME_RE.test(username.trim())) {
      return setError('Username must be 3 to 30 characters: letters, numbers, or underscores.');
    }
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) {
      return setError('Passwords do not match.');
    }

    setSubmitting(true);
    try {
      // Creates the account, signs in, and the route guard moves the user on
      await signup(username.trim(), password);
    } catch (err) {
      setError(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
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
          label="Username"
          id="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Choose a username"
          hint="3 to 30 characters: letters, numbers, or underscores"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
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
