import { useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar';
import AuthLayout from '../components/AuthLayout';
import Message from '../components/Message';
import ProfileForm from '../components/ProfileForm';
import { authButton, authLinkBlock } from '../components/authStyles';
import { btnSecondary } from '../components/buttons';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

// The account page: who you are signed in as (picture, name, email, time zone), an Edit profile button that
// opens the form, and the account actions (Change password).
export default function Profile() {
  usePageTitle('Profile');
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  if (editing) {
    return (
      <AuthLayout homeTo="/dashboard" title="Edit profile" subtitle="Change your picture, name or time zone." largeTitle>
        <ProfileForm
          submitLabel="Save changes"
          onSaved={() => {
            setEditing(false);
            setSaved(true);
          }}
          onCancel={() => setEditing(false)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      homeTo="/dashboard"
      title="Profile"
      largeTitle
      footer={
        <Link to="/dashboard" className={authLinkBlock}>
          Back to Dashboard
        </Link>
      }
    >
      <div className="space-y-6">
        {saved && <Message type="success">Profile saved.</Message>}

        <div data-tour="profile-card" className="flex items-center gap-4">
          <Avatar avatar={user.avatar} size="h-20 w-20" />
          <div className="min-w-0">
            <p className="break-words font-display text-xl font-semibold leading-tight text-ink">
              {user.displayName || 'No name yet'}
            </p>
            <p className="mt-1 break-words text-sm text-muted">{user.email}</p>
            {user.role === 'admin' && (
              <span className="mt-2 inline-block rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink">
                Admin
              </span>
            )}
          </div>
        </div>

        <dl className="space-y-3 rounded-xl border border-line p-4 text-sm">
          <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
            <dt className="text-muted">Email</dt>
            <dd className="font-semibold text-ink">{user.emailVerified ? 'Verified' : 'Not verified yet'}</dd>
          </div>
          <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
            <dt className="text-muted">Time zone</dt>
            <dd className="break-words font-semibold text-ink">{user.timeZone ? user.timeZone.replace(/_/g, ' ') : 'Not set'}</dd>
          </div>
        </dl>

        <button type="button" onClick={() => { setSaved(false); setEditing(true); }} className={authButton}>
          Edit profile
        </button>

        <section aria-labelledby="account-actions" className="space-y-3 border-t border-line pt-6">
          <h2 id="account-actions" className="text-[13px] font-semibold text-ink">
            Account
          </h2>
          <Link to="/change-password" className={`${btnSecondary} w-full`}>
            Change password
          </Link>
        </section>
      </div>
    </AuthLayout>
  );
}
