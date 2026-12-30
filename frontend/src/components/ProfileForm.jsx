import { useState } from 'react';
import AuthField from './AuthField';
import Avatar from './Avatar';
import Message from './Message';
import { authButton } from './authStyles';
import { btnSecondary } from './buttons';
import { AVATAR_KEYS, avatarName } from '../lib/avatars';
import { browserTimeZone, timeZoneList } from '../lib/timeZones';
import { useAuth } from '../auth/useAuth';

export const NAME_MAX = 40;

// Returns a short message when the name cannot be saved, otherwise an empty string
export function nameProblem(name) {
  const clean = name.replace(/\s+/g, ' ').trim();
  if ([...clean].length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer.`;
  if (/[<>]/.test(clean)) return 'The name has characters that are not allowed.';
  return '';
}

// The form of the one-time profile step and of the Profile page: display name, time zone, picture.
// onSaved(user) runs after a successful save. onSkip (setup only) shows a "Skip for now" button;
// onCancel (Profile page) shows a Cancel button.
export default function ProfileForm({ submitLabel, onSaved, onSkip, onCancel, notice }) {
  const { user, updateProfile } = useAuth();
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [timeZone, setTimeZone] = useState(user.timeZone || browserTimeZone());
  const [avatar, setAvatar] = useState(user.avatar);
  const [nameError, setNameError] = useState('');
  const [banner, setBanner] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const zones = timeZoneList(timeZone);

  async function run(action) {
    setBusy(true);
    setBanner('');
    try {
      const updated = await action();
      return updated;
    } catch (err) {
      setBanner(err.status ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaved(false);
    const problem = nameProblem(displayName);
    setNameError(problem);
    if (problem) return;
    const updated = await run(() => updateProfile({ displayName, timeZone, avatar }));
    if (updated) {
      setSaved(true);
      if (onSaved) onSaved(updated);
    }
  }

  async function handleSkip() {
    const updated = await run(() => updateProfile({ skip: true }));
    if (updated && onSkip) onSkip(updated);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {notice}
      {banner && <Message>{banner}</Message>}
      {saved && !banner && <Message type="success">Profile saved.</Message>}

      <fieldset>
        <legend className="block text-[13px] font-semibold text-ink">Picture</legend>
        <div className="mt-3 flex items-center gap-4">
          <Avatar avatar={avatar} size="h-16 w-16" />
          <p className="text-xs leading-5 text-muted">Pick one of the pictures below. You can change it later.</p>
        </div>
        <div role="radiogroup" aria-label="Choose a picture" className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {AVATAR_KEYS.map((key) => (
            <label key={key} className="relative flex min-h-14 cursor-pointer items-center justify-center rounded-full">
              <input
                type="radio"
                name="avatar"
                value={key}
                checked={avatar === key}
                onChange={() => setAvatar(key)}
                aria-label={avatarName(key)}
                className="peer sr-only"
              />
              <span className="rounded-full p-0.5 ring-2 ring-transparent ring-offset-2 peer-checked:ring-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-brand">
                <Avatar avatar={key} size="h-12 w-12" />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <AuthField
        label="Display name"
        id="displayName"
        type="text"
        autoComplete="nickname"
        placeholder="Your name (optional)"
        maxLength={NAME_MAX + 20}
        hint={nameError ? undefined : 'Shown in the menu instead of your email.'}
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        error={nameError}
      />

      <div>
        <label htmlFor="timeZone" className="block text-[13px] font-semibold text-ink">
          Time zone
        </label>
        <select
          id="timeZone"
          aria-describedby="timeZone-hint"
          value={timeZone}
          onChange={(event) => setTimeZone(event.target.value)}
          className="mt-2 block h-11 w-full rounded-[10px] border border-field bg-white px-3 text-base text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 sm:text-sm"
        >
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        <p id="timeZone-hint" className="mt-1.5 text-xs text-muted">
          Filled in from this browser. It is saved with your account for later use.
        </p>
      </div>

      <div className="space-y-3">
        <button type="submit" disabled={busy} className={authButton}>
          {busy ? 'Saving...' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} className={`${btnSecondary} w-full`}>
            Cancel
          </button>
        )}
        {onSkip && (
          <button type="button" onClick={handleSkip} disabled={busy} className={`${btnSecondary} w-full`}>
            Skip for now
          </button>
        )}
      </div>
    </form>
  );
}
