import { useCallback, useEffect, useState } from 'react';
import AppShell from '../components/AppShell';
import Field from '../components/Field';
import Message from '../components/Message';
import PageHeading from '../components/PageHeading';
import { Loading, Skeleton } from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import { btnPrimary } from '../components/buttons';
import { api } from '../lib/api';
import { DEVICE_CODE_RE, timeAgo } from '../lib/format';
import { usePageTitle } from '../hooks/usePageTitle';

const lastSeenText = (device) => (device.lastSeen ? `Last seen ${timeAgo(device.lastSeen)}` : 'Never seen');

const LINK_BUTTON =
  'inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

// "Unlink owner" and its "are you sure" box, shared by the table and the phone list
function UnlinkConfirm({ device, onConfirm, onCancel }) {
  return (
    <div className="rounded-xl border border-danger-border bg-danger-bg p-3">
      <p className="text-sm text-danger-text">
        Unlink {device.deviceCode} from {device.owner}? They will lose access to it.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => onConfirm(device.deviceCode)}
          className="min-h-11 rounded-xl bg-danger-title px-4 py-2 text-sm font-semibold text-white hover:bg-danger-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Yes, unlink
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// From md up: a table with the columns of the design
function DevicesTable({ devices, confirmCode, setConfirmCode, onUnlink }) {
  return (
    <div className="mt-4 hidden md:block">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="bg-brand-soft text-ink">
            <th scope="col" className="rounded-l-lg px-3 py-2.5 font-semibold">Code</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">Owner</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">Device name</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">Status</th>
            <th scope="col" className="px-3 py-2.5 font-semibold">Last seen</th>
            <th scope="col" className="rounded-r-lg px-3 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {devices.map((device) => (
            <DeviceRows
              key={device.deviceCode}
              device={device}
              confirming={confirmCode === device.deviceCode}
              setConfirmCode={setConfirmCode}
              onUnlink={onUnlink}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DeviceRows({ device, confirming, setConfirmCode, onUnlink }) {
  return (
    <>
      <tr className="border-b border-line last:border-b-0">
        <th scope="row" className="px-3 py-4 font-semibold text-ink">{device.deviceCode}</th>
        <td className="px-3 py-4 text-ink">{device.owner || 'Not claimed yet'}</td>
        <td className="px-3 py-4 text-ink">{device.name || '—'}</td>
        <td className="px-3 py-4">
          <StatusBadge online={device.online} />
        </td>
        <td className="px-3 py-4 text-muted">{lastSeenText(device)}</td>
        <td className="px-3 py-4 text-right">
          {device.owner && !confirming && (
            <button
              type="button"
              onClick={() => setConfirmCode(device.deviceCode)}
              aria-label={`Unlink owner of ${device.deviceCode}`}
              className={LINK_BUTTON}
            >
              Unlink owner
            </button>
          )}
        </td>
      </tr>
      {device.owner && confirming && (
        <tr>
          <td colSpan={6} className="px-3 pb-4">
            <UnlinkConfirm device={device} onConfirm={onUnlink} onCancel={() => setConfirmCode(null)} />
          </td>
        </tr>
      )}
    </>
  );
}

// On a phone: one stacked block per device, no sideways scrolling
function DevicesList({ devices, confirmCode, setConfirmCode, onUnlink }) {
  return (
    <ul className="mt-4 divide-y divide-line border-t border-line md:hidden">
      {devices.map((device) => (
        <li key={device.deviceCode} className="py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-ink">{device.deviceCode}</p>
              <p className="mt-2 text-base text-ink">{device.name || 'Device name: —'}</p>
              <p className="mt-2 text-sm text-muted">{device.owner || 'Not claimed yet'}</p>
              <p className="mt-1 text-xs text-muted">{lastSeenText(device)}</p>
            </div>
            <StatusBadge online={device.online} />
          </div>
          {device.owner && confirmCode !== device.deviceCode && (
            <button
              type="button"
              onClick={() => setConfirmCode(device.deviceCode)}
              aria-label={`Unlink owner of ${device.deviceCode}`}
              className={`${LINK_BUTTON} mt-3 min-h-11`}
            >
              Unlink owner
            </button>
          )}
          {device.owner && confirmCode === device.deviceCode && (
            <div className="mt-3">
              <UnlinkConfirm device={device} onConfirm={onUnlink} onCancel={() => setConfirmCode(null)} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function AdminDevices() {
  usePageTitle('Admin Devices');
  const [devices, setDevices] = useState(null); // null while loading
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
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

  async function handleRegister(event) {
    event.preventDefault();
    setFormError('');
    setNotice('');

    const value = code.trim().toUpperCase();
    if (!DEVICE_CODE_RE.test(value)) {
      setFormError('Device code must be 3 to 32 characters: letters, numbers, or dashes (for example NH3-123).');
      return;
    }

    setSaving(true);
    try {
      await api('/api/admin/devices', { method: 'POST', body: { deviceCode: value } });
      setNotice(`${value} was registered successfully.`);
      setCode('');
      await load();
    } catch (err) {
      setFormError(err.status === 409 ? `${value} is already registered. Enter a different code.` : err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleUnlink(deviceCode) {
    setActionError('');
    try {
      await api(`/api/admin/devices/${encodeURIComponent(deviceCode)}/owner`, { method: 'DELETE' });
      setConfirmCode(null);
      await load();
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <AppShell>
      <div className="space-y-4 sm:space-y-6">
        <PageHeading
          title="Admin Devices"
          subtitle="Register device codes and manage devices across accounts."
          compact
        />

        <section aria-labelledby="register-heading" className="rounded-[20px] border border-line bg-white p-5 sm:p-6">
          <h2 id="register-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
            Register a device code
          </h2>
          <form onSubmit={handleRegister} noValidate className="mt-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="sm:w-80">
                <Field
                  label="Device code"
                  id="adminDeviceCode"
                  placeholder="NH3-XXXX"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  invalid={Boolean(formError)}
                  describedBy={formError ? 'adminDeviceCodeMessage' : undefined}
                  labelClass="!text-[13px]"
                />
              </div>
              <button type="submit" disabled={saving} className={`${btnPrimary} w-full sm:w-auto`}>
                {saving ? 'Registering...' : 'Register code'}
              </button>
            </div>
            {formError && <Message id="adminDeviceCodeMessage" className="mt-4">{formError}</Message>}
            {notice && <Message type="success" className="mt-4">{notice}</Message>}
          </form>
        </section>

        <section aria-labelledby="all-heading" className="rounded-[20px] border border-line bg-white p-5 sm:p-6">
          <h2 id="all-heading" className="font-display text-[22px] font-semibold leading-tight text-ink">
            All devices
          </h2>
          {loadError && <Message className="mt-4">{loadError}</Message>}
          {actionError && <Message className="mt-4">{actionError}</Message>}
          {!loadError && devices === null && (
            <Loading label="Loading devices" className="mt-4 space-y-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </Loading>
          )}
          {devices && devices.length === 0 && (
            <div className="mt-4 border-t border-line px-2 py-8 text-center">
              <h3 className="font-display text-base font-semibold text-ink">No devices registered yet</h3>
              <p className="mt-2 text-sm text-muted">Register a device code to get started.</p>
            </div>
          )}
          {devices && devices.length > 0 && (
            <>
              <DevicesTable devices={devices} confirmCode={confirmCode} setConfirmCode={setConfirmCode} onUnlink={handleUnlink} />
              <DevicesList devices={devices} confirmCode={confirmCode} setConfirmCode={setConfirmCode} onUnlink={handleUnlink} />
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}
