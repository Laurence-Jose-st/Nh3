import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import AuthLayout from '../components/AuthLayout';
import PageHeading from '../components/PageHeading';
import AuthField from '../components/AuthField';
import Message from '../components/Message';
import { authButton, authLinkBlock } from '../components/authStyles';
import { api } from '../lib/api';
import { PASSWORD_HINT, passwordProblem } from '../lib/password';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

// The forced first-sign-in change stays a standalone page (no menu to wander off to); otherwise the page sits
// inside the normal app layout with the sidebar, like the Profile page it comes from.
function Frame({ standalone, subtitle, footer, children }) {
  if (standalone) {
    return (
      <AuthLayout homeTo="/dashboard" title="Change password" subtitle={subtitle} footer={footer}>
        {children}
      </AuthLayout>
    );
  }
  return (
    <AppShell>
      <div className="space-y-4 sm:space-y-6">
        <PageHeading title="Change password" subtitle={subtitle || 'Update the password you use to sign in.'} />
        <div className="w-full max-w-xl rounded-[20px] border border-line bg-white p-5 sm:p-6">
          {children}
          {footer && <div className="mt-4 border-t border-line pt-2">{footer}</div>}
        </div>
      </div>
    </AppShell>
  );
}

const BANNER_ID = 'change-password-banner';
const FIELD_ERROR_BANNER = 'Your password wasn’t updated. Check the highlighted field and try again.';

export default function ChangePassword() {
  usePageTitle('Change password');
  const { user, applySession } = useAuth();
  const firstSignIn = Boolean(user && user.mustChangePassword);
  // Remembered from the first render: saving clears mustChangePassword, but this page was still the forced first step
  const [wasFirstSignIn] = useState(firstSignIn);
  // From the Profile page the person goes back there; the forced first-sign-in change leads on to the Dashboard
  const backTo = wasFirstSignIn ? '/dashboard' : '/profile';
  const backLabel = wasFirstSignIn ? 'Back to Dashboard' : 'Back to Profile';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState({}); // { current, next, confirm }
  const [banner, setBanner] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBanner('');

    const errors = {};
    if (!currentPassword) errors.current = 'Enter your current password.';
    const problem = passwordProblem(newPassword);
    if (problem) errors.next = problem;
    else if (newPassword !== confirm) errors.confirm = 'Passwords don’t match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return setBanner(FIELD_ERROR_BANNER);

    setSubmitting(true);
    try {
      const session = await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      // The backend ended the other sessions and gave this device a new one, so the user stays signed in
      applySession(session);
      setDone(true);
    } catch (err) {
      if (err.status === 401) {
        setFieldErrors({ current: 'Current password is incorrect.' });
        setBanner(FIELD_ERROR_BANNER);
      } else if (err.status === 400) {
        setFieldErrors({ next: PASSWORD_HINT });
        setBanner(FIELD_ERROR_BANNER);
      } else {
        setFieldErrors({});
        setBanner(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
      }
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Frame standalone={wasFirstSignIn} subtitle="Your password is updated.">
        <div className="space-y-4">
          <Message type="success">Password updated successfully.</Message>
          <Link to={backTo} className={authButton}>
            {backLabel}
          </Link>
        </div>
      </Frame>
    );
  }

  return (
    <Frame
      standalone={wasFirstSignIn}
      subtitle="Update the password you use to sign in."
      footer={
        firstSignIn ? null : (
          <Link to="/profile" className={authLinkBlock}>
            Cancel
          </Link>
        )
      }
    >
      <form onSubmit={handleSubmit} className="space-y-[15px]" noValidate>
        {firstSignIn && (
          <Message type="warning">First sign-in: Change your temporary password before continuing.</Message>
        )}
        {banner && <Message id={BANNER_ID}>{banner}</Message>}
        <AuthField
          label="Current password"
          id="current"
          type="password"
          revealable
          autoComplete="current-password"
          placeholder="Enter current password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          error={fieldErrors.current}
        />
        <AuthField
          label="New password"
          id="new"
          type="password"
          revealable
          autoComplete="new-password"
          placeholder="Enter new password"
          hint={fieldErrors.next ? undefined : PASSWORD_HINT}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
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
    </Frame>
  );
}
