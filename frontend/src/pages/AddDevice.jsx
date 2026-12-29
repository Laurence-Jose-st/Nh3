import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import CheckList, { PENDING_CHECKS } from '../components/CheckList';
import Field from '../components/Field';
import Message from '../components/Message';
import PageHeading from '../components/PageHeading';
import Stepper from '../components/Stepper';
import { btnPrimary, btnSecondary } from '../components/buttons';
import { api } from '../lib/api';
import { DEVICE_CODE_RE } from '../lib/format';
import { usePageTitle } from '../hooks/usePageTitle';

const H2 = 'font-display text-[22px] font-semibold leading-tight text-ink';

// The text of the red box: the hint (or message) of the first check that did not pass
function firstProblem(checks) {
  const bad = checks.find((check) => check.status === 'fail') || checks.find((check) => check.status !== 'pass');
  if (!bad) return 'Fix the problems below, then try again.';
  return [bad.message, bad.hint].filter(Boolean).join(' ') || `${bad.label}.`;
}

export default function AddDevice() {
  usePageTitle('Device setup');
  const [phase, setPhase] = useState('enter'); // enter | checking | failed | done
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const step = phase === 'enter' ? 1 : phase === 'done' ? 3 : 2;

  async function runChecks(event) {
    if (event) event.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!DEVICE_CODE_RE.test(clean)) {
      setError('Enter a valid device code, for example NH3-123.');
      return;
    }
    setError('');
    setCode(clean);
    setPhase('checking');
    try {
      // The backend runs the three checks and links the device only if none fails
      const data = await api('/api/devices/claim', { method: 'POST', body: { deviceCode: clean } });
      setResult(data);
      setPhase(data.linked ? 'done' : 'failed');
    } catch (err) {
      setError(
        err.status === 403
          ? 'Verify your email before adding a device. Use the “Resend email” button above if you need a new link.'
          : err.message
      );
      setPhase('enter');
    }
  }

  const warnings = result ? result.checks.filter((check) => check.status === 'warning') : [];

  return (
    <AppShell>
      <div className="space-y-4 sm:space-y-6">
        <PageHeading
          eyebrow="Sensor management"
          title="Device setup"
          subtitle="Connect an amoNHa sensor to this workspace."
        />

        <div className="rounded-[20px] border border-line bg-white p-5 sm:p-6">
          <Stepper current={step} />

          {phase === 'enter' && (
            <form onSubmit={runChecks} className="mt-5 space-y-4" noValidate>
              <div>
                <h2 className={H2}>Enter your device code</h2>
                <p className="mt-2 text-sm text-muted">Find the code on your sensor label.</p>
              </div>
              {error && <Message>{error}</Message>}
              <Field
                label="Device code"
                id="deviceCode"
                placeholder="NH3-123"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
              <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={!code.trim()} className={btnPrimary}>
                  Check device
                </button>
                <Link to="/devices" className={btnSecondary}>
                  Cancel
                </Link>
              </div>
            </form>
          )}

          {phase === 'checking' && (
            <div className="mt-5 space-y-3">
              <div>
                <h2 className={H2}>Checking {code}</h2>
                <p className="mt-2 text-sm text-muted">This only takes a moment.</p>
              </div>
              <div aria-live="polite">
                <CheckList checks={PENDING_CHECKS} />
              </div>
            </div>
          )}

          {phase === 'failed' && result && (
            <div className="mt-5 space-y-4">
              <Message title="Device check needs attention">{firstProblem(result.checks)}</Message>
              <h2 className={H2}>Diagnostic checklist</h2>
              <CheckList checks={result.checks} />
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={runChecks} className={btnPrimary}>
                  Try again
                </button>
                <button type="button" onClick={() => setPhase('enter')} className={btnSecondary}>
                  Back to code
                </button>
              </div>
            </div>
          )}

          {phase === 'done' && result && (
            <div className="mt-6 flex flex-col items-center px-2 pb-4 pt-4 text-center sm:pt-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              </span>
              <h2 className="mt-3 font-display text-[22px] font-semibold text-ink">Device added</h2>
              <p className="mt-2 max-w-sm text-sm text-muted">
                {result.deviceCode} passed its checks and is ready to send readings.
              </p>
              {warnings.length > 0 && (
                <div className="mt-4 w-full max-w-lg text-left">
                  <Message type="warning" title="Passed with warnings">
                    {warnings.map((check) => [check.message, check.hint].filter(Boolean).join(' ') || check.label).join(' ')}
                  </Message>
                </div>
              )}
              <Link to="/devices" className={`${btnPrimary} mt-5`}>
                Back to devices
              </Link>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
