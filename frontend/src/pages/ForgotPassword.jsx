import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLinkBlock } from '../components/authStyles';
import { api } from '../lib/api';
import { emailProblem } from '../lib/email';
import { usePageTitle } from '../hooks/usePageTitle';

const ERROR_ID = 'forgot-error';

export default function ForgotPassword() {
  usePageTitle('Forgot password');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const problem = emailProblem(email);
    if (problem) return setError(problem);

    setError('');
    setSubmitting(true);
    try {
      await api('/api/auth/forgot-password', { method: 'POST', body: { email: email.trim() }, auth: false });
      setSent(true);
    } catch (err) {
      setError(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
    }
    setSubmitting(false);
  }

  const footer = (
    <Link to="/login" className={authLinkBlock}>
      Back to sign in
    </Link>
  );

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle="Your reset link is on its way." footer={footer}>
        <Message type="success" title="Check your inbox">
          If <span className="break-words font-semibold">{email.trim()}</span> has an account, we sent a link to reset
          the password. It works for 1 hour. Check your Spam folder if you don’t see it.
        </Message>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot password"
      subtitle="Enter your email and we’ll send you a link to choose a new password."
      footer={footer}
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && (
          <Message id={ERROR_ID} title="Couldn’t send the email">
            {error}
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
          invalid={Boolean(error)}
          describedBy={error ? ERROR_ID : undefined}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Sending...' : 'Send reset link'}
        </button>
      </form>
    </AuthLayout>
  );
}
