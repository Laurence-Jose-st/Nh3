import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar';
import AppShell from '../components/AppShell';
import MaskedEmail from '../components/MaskedEmail';
import Message from '../components/Message';
import PasswordDialog from '../components/PasswordDialog';
import PageHeading from '../components/PageHeading';
import ProfileForm from '../components/ProfileForm';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import { btnPrimary, btnSecondary } from '../components/buttons';
import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';

// Width and look of the card on the account pages (same as the Devices cards: 20 px radius, padding 20 / 24)
const CARD = 'w-full rounded-[20px] border border-line bg-white p-5 sm:p-6';
const CARD_TITLE = 'font-display text-[22px] font-semibold leading-tight text-ink';

// "Jun 12, 2025" in the person's own time zone (falls back to the browser's if the saved one is not known)
function joinedText(user) {
  if (!user.createdAt) return '—';
  const date = new Date(user.createdAt);
  if (Number.isNaN(date.getTime())) return '—';
  const options = { month: 'short', day: 'numeric', year: 'numeric' };
  try {
    return date.toLocaleDateString('en-US', { ...options, timeZone: user.timeZone || undefined });
  } catch {
    return date.toLocaleDateString('en-US', options);
  }
}

function Row({ label, value }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:[&:nth-last-child(2)]:border-b-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="break-words text-sm font-semibold text-ink sm:text-right">{value}</dd>
    </div>
  );
}

function Setting({ title, text, children }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-line p-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-sm text-muted">{text}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Stat({ value, label, text = false }) {
  return (
    <div className="rounded-xl border border-line bg-brand-soft/40 p-4">
      <p className={`font-display font-semibold text-ink ${text ? 'text-base leading-snug sm:text-xl' : 'text-2xl leading-none'}`}>{value}</p>
      <p className="mt-2 text-xs font-semibold text-muted">{label}</p>
    </div>
  );
}

// A few numbers from the devices the person can see: how many, how many are online, and the newest reading
function Workspace() {
  const [devices, setDevices] = useState(null); // null while loading, false if it could not load
  useEffect(() => {
    let active = true;
    api('/api/devices')
      .then((list) => active && setDevices(list))
      .catch(() => active && setDevices(false));
    return () => {
      active = false;
    };
  }, []);

  const ready = Array.isArray(devices);
  const newest = ready
    ? devices.map((d) => d.lastSeen).filter(Boolean).sort().pop()
    : null;
  return (
    <section aria-labelledby="workspace-title" className={CARD}>
      <h2 id="workspace-title" className={CARD_TITLE}>
        Your workspace
      </h2>
      <p className="mt-1 text-sm text-muted">Right now</p>
      {devices === false ? (
        <p className="mt-4 text-sm text-muted">We couldn’t load your devices. Refresh the page to try again.</p>
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-3" aria-busy={devices === null}>
          <Stat value={ready ? devices.length : '…'} label="Devices linked" />
          <Stat value={ready ? devices.filter((d) => d.online).length : '…'} label="Online now" />
          <Stat text value={ready ? (newest ? timeAgo(newest) : 'None yet') : '…'} label="Latest reading" />
        </div>
      )}
    </section>
  );
}

// The account page: who you are signed in as (picture, name, email, time zone), an Edit profile button that
// opens the form, and the account actions (Change password).
export default function Profile() {
  usePageTitle('Profile');
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [choosingPassword, setChoosingPassword] = useState(false);
  const [showEmail, setShowEmail] = useState(false); // the address is hidden until the eye button is pressed

  if (editing) {
    return (
      <AppShell>
        <div className="space-y-4 sm:space-y-6">
          <PageHeading title="Edit profile" subtitle="Change your picture, name or time zone." />
          <div className={CARD}>
        <ProfileForm
          submitLabel="Save changes"
          onSaved={() => {
            setEditing(false);
            setSaved(true);
          }}
          onCancel={() => setEditing(false)}
        />
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-4 sm:space-y-6">
        <PageHeading title="Profile" subtitle="Your picture, name and account." />
        {saved && <Message type="success">Profile saved.</Message>}

        <section aria-label="You" data-tour="profile-card" className={`${CARD} flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5`}>
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Avatar avatar={user.avatar} size="h-20 w-20" />
            <div className="min-w-0">
              <p className="break-words font-display text-[22px] font-semibold leading-tight text-ink">
                {user.displayName || 'No name yet'}
              </p>
              <p className="mt-1 text-sm text-muted">
                <MaskedEmail email={user.email} shown={showEmail} onToggle={() => setShowEmail((v) => !v)} />
              </p>
              {user.role === 'admin' && (
                <span className="mt-2 inline-block rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink">
                  Admin
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
            className={`${btnPrimary} w-full sm:w-auto sm:px-6`}
          >
            Edit profile
          </button>
        </section>

        <section aria-labelledby="personal-info" className={CARD}>
          <h2 id="personal-info" className={CARD_TITLE}>
            Personal information
          </h2>
          <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
            <Row
              label="Email"
              value={<MaskedEmail email={user.email} shown={showEmail} onToggle={() => setShowEmail((v) => !v)} />}
            />
            <Row label="Email status" value={user.emailVerified ? 'Verified' : 'Not verified yet'} />
            <Row label="Time zone" value={user.timeZone ? user.timeZone.replace(/_/g, ' ') : 'Not set'} />
            <Row label="Date joined" value={joinedText(user)} />
          </dl>
        </section>

        <Workspace />

        <section aria-labelledby="account-actions" className={CARD}>
          <h2 id="account-actions" className={CARD_TITLE}>
            Account settings
          </h2>
          <div className="mt-4">
            <Setting title="Password" text="Update your account password.">
              {/* With a verified email the person first chooses how (link by email, or the current password) */}
              {user.emailVerified && !user.mustChangePassword ? (
                <button type="button" onClick={() => setChoosingPassword(true)} className={`${btnSecondary} px-5`}>
                  Change
                </button>
              ) : (
                <Link to="/change-password" className={`${btnSecondary} px-5`}>
                  Change
                </Link>
              )}
            </Setting>
          </div>
        </section>
      </div>
      {choosingPassword && <PasswordDialog email={user.email} onClose={() => setChoosingPassword(false)} />}
    </AppShell>
  );
}
