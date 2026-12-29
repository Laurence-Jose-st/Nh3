import { useCallback, useEffect, useState } from 'react';
import AppHeader from '../components/AppHeader';
import StatusBadge from '../components/StatusBadge';
import Field from '../components/Field';
import Message from '../components/Message';
import PageHeading from '../components/PageHeading';
import { CardSkeleton, Loading } from '../components/Skeleton';
import { api } from '../lib/api';
import { DEVICE_CODE_RE, timeAgo } from '../lib/format';
import { usePageTitle } from '../hooks/usePageTitle';

const EMPTY_FORM = { deviceCode: '', name: '', location: '' };

// The code is the title when the device has no name, so only repeat it under a name
function subtitle(device) {
  return [device.name ? device.deviceCode : null, device.location].filter(Boolean).join(' · ');
}

export default function AdminDevices() {
  usePageTitle('Admin');
  const [devices, setDevices] = useState(null); // null while loading
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmCode, setConfirmCode] = useState(null); // device waiting for "Yes, unlink"
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    try {
      setDevices(await api('/api/admin/devices'));
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  function setField(name) {
    return (event) => setForm((current) => ({ ...current, [name]: event.target.value }));
  }

  async function handleRegister(event) {
    event.preventDefault();
    setFormError('');
    setNotice('');

    const code = form.deviceCode.trim().toUpperCase();
    if (!DEVICE_CODE_RE.test(code)) {
      setFormError('Device code must be 3 to 32 characters: letters, numbers, or dashes (for example NH3-123).');
      return;
    }

    setSaving(true);
    try {
      await api('/api/admin/devices', {
        method: 'POST',
        body: { deviceCode: code, name: form.name.trim(), location: form.location.trim() },
      });
      setNotice(`Device ${code} registered. Users can now link it with this code.`);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleUnlink(code) {
    setActionError('');
    try {
      await api(`/api/admin/devices/${encodeURIComponent(code)}/owner`, { method: 'DELETE' });
      setConfirmCode(null);
      await load();
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <PageHeading
          eyebrow="Administration / Devices"
          title="Devices"
          subtitle="Register device codes so users can link their devices."
        />

        <section className="mt-6 rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6" aria-labelledby="register-heading">
          <h2 id="register-heading" className="text-lg font-bold text-ink">
            Register a device code
          </h2>
          <form onSubmit={handleRegister} className="mt-4 space-y-4 sm:max-w-md" noValidate>
            {formError && <Message>{formError}</Message>}
            {notice && <Message type="success">{notice}</Message>}
            <Field
              label="Device code"
              id="adminDeviceCode"
              placeholder="NH3-123"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              value={form.deviceCode}
              onChange={setField('deviceCode')}
              required
            />
            <Field label="Name (optional)" id="adminName" value={form.name} onChange={setField('name')} maxLength={100} />
            <Field
              label="Location (optional)"
              id="adminLocation"
              value={form.location}
              onChange={setField('location')}
              maxLength={100}
            />
            <button
              type="submit"
              disabled={saving || !form.deviceCode.trim()}
              className="flex h-[46px] w-full items-center justify-center rounded-[9px] bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {saving ? 'Registering...' : 'Register device'}
            </button>
          </form>
        </section>

        <section className="mt-8" aria-labelledby="all-heading">
          <h2 id="all-heading" className="text-lg font-bold text-ink">
            All devices
          </h2>
          <div className="mt-4">
            {loadError && <Message>{loadError}</Message>}
            {actionError && <Message>{actionError}</Message>}
            {!loadError && devices === null && (
              <Loading label="Loading devices" className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <CardSkeleton key={i} lines={2} />
                ))}
              </Loading>
            )}
            {devices && devices.length === 0 && <p className="text-muted">No devices registered yet.</p>}

            {devices && devices.length > 0 && (
              <ul className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {devices.map((device) => (
                  <li key={device.deviceCode} className="rounded-2xl border border-line bg-white p-4 shadow-card">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold text-ink">{device.name || device.deviceCode}</h3>
                        {subtitle(device) && <p className="truncate text-sm text-muted">{subtitle(device)}</p>}
                      </div>
                      <StatusBadge online={device.online} />
                    </div>
                    <p className="mt-3 text-sm text-muted">
                      {device.lastSeen ? `Last seen ${timeAgo(device.lastSeen)}` : 'No data received yet'}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      Owner: {device.owner ? <span className="font-medium text-ink">{device.owner}</span> : 'Not linked'}
                    </p>

                    {device.owner && confirmCode !== device.deviceCode && (
                      <button
                        type="button"
                        onClick={() => setConfirmCode(device.deviceCode)}
                        className="mt-3 min-h-11 w-full rounded-[9px] border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        Unlink owner
                      </button>
                    )}
                    {device.owner && confirmCode === device.deviceCode && (
                      <div className="mt-3 rounded-xl border border-danger-border bg-danger-bg p-3">
                        <p className="text-sm text-danger-text">
                          Unlink {device.deviceCode} from {device.owner}? They will lose access to it.
                        </p>
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => handleUnlink(device.deviceCode)}
                            className="min-h-11 rounded-[9px] bg-danger-title px-4 py-2 text-sm font-semibold text-white hover:bg-danger-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                          >
                            Yes, unlink
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCode(null)}
                            className="min-h-11 rounded-[9px] border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
