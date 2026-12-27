import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Stepper from '../components/Stepper';
import CheckList, { PENDING_CHECKS } from '../components/CheckList';
import Field from '../components/Field';
import Message from '../components/Message';
import { api } from '../lib/api';
import { DEVICE_CODE_RE } from '../lib/format';

const PRIMARY =
  'flex min-h-11 w-full items-center justify-center rounded-lg bg-teal-700 px-4 py-3 text-base font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60';
const SECONDARY =
  'flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 px-4 py-3 text-base font-medium text-slate-700 hover:bg-slate-100';

export default function AddDevice() {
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
      setError(err.message);
      setPhase('enter');
    }
  }

  return (
    <div className="min-h-dvh bg-slate-50">
      <AppHeader />
      <main className="mx-auto max-w-md px-4 py-6 sm:py-10">
        <div className="rounded-2xl bg-white p-6 shadow-lg sm:p-8">
          <Stepper current={step} />

          {phase === 'enter' && (
            <form onSubmit={runChecks} className="mt-6 space-y-4" noValidate>
              <div>
                <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Connect your device</h1>
                <p className="mt-1 text-sm text-slate-600">Find the code on your device label.</p>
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
              <button type="submit" disabled={!code.trim()} className={PRIMARY}>
                Check device
              </button>
              <Link to="/dashboard" className="flex min-h-11 items-center justify-center text-sm font-medium text-teal-700 hover:underline">
                Skip for now
              </Link>
            </form>
          )}

          {phase === 'checking' && (
            <div className="mt-6 space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Checking {code}</h1>
                <p className="mt-1 text-sm text-slate-600">This only takes a moment.</p>
              </div>
              <div aria-live="polite">
                <CheckList checks={PENDING_CHECKS} />
              </div>
            </div>
          )}

          {phase === 'failed' && result && (
            <div className="mt-6 space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">We could not connect {result.deviceCode}</h1>
                <p className="mt-1 text-sm text-slate-600">Fix the problems below, then try again.</p>
              </div>
              <CheckList checks={result.checks} />
              <button type="button" onClick={runChecks} className={PRIMARY}>
                Try again
              </button>
              <button type="button" onClick={() => setPhase('enter')} className={SECONDARY}>
                Change code
              </button>
              <Link to="/dashboard" className="flex min-h-11 items-center justify-center text-sm font-medium text-teal-700 hover:underline">
                Skip for now
              </Link>
            </div>
          )}

          {phase === 'done' && result && (
            <div className="mt-6 space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Device {result.deviceCode} is connected</h1>
                <p className="mt-1 text-sm text-slate-600">It is now linked to your account.</p>
              </div>
              <CheckList checks={result.checks} />
              <Link to="/dashboard" className={PRIMARY}>
                Go to Dashboard
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
