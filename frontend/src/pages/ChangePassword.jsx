import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton } from '../components/authStyles';
import { api } from '../lib/api';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

const ERROR_ID = 'change-password-error';

export default function ChangePassword() {
  usePageTitle('Change password');
  const { user, clearSession } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (newPassword.length < 8) return setError('New password must be at least 8 characters.');
    if (newPassword !== confirm) return setError('New passwords do not match.');

    setSubmitting(true);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      // The backend ends every session, so sign in again with the new password
      clearSession();
      navigate('/login', {
        replace: true,
        state: { message: 'Password changed. Please sign in with your new password.' },
      });
    } catch (err) {
      setError(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      homeTo="/dashboard"
      title="Change your password"
      subtitle={
        user && user.mustChangePassword
          ? 'You must choose a new password before you continue.'
          : 'Choose a new password for your account.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <AuthField
          label="Current password"
          id="current"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
        <AuthField
          label="New password"
          id="new"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
        <AuthField
          label="Confirm new password"
          id="confirm"
          type="password"
          autoComplete="new-password"
          describedBy={error ? ERROR_ID : undefined}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        {error && (
          <Message id={ERROR_ID} title="Couldn’t change your password">
            {error}
          </Message>
        )}
        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Saving...' : 'Change password'}
        </button>
      </form>
    </AuthLayout>
  );
}
