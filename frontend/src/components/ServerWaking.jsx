import { useAuth } from '../auth/useAuth';
import { usePageTitle } from '../hooks/usePageTitle';
import AuthLayout from './AuthLayout';
import { authButton } from './authStyles';

// Shown when the site opens and the server does not answer yet. It goes away by itself when the server answers.
export default function ServerWaking() {
  const { status, retry } = useAuth();
  const gaveUp = status === 'unreachable';
  const title = gaveUp ? 'Can’t reach the server' : 'Waking up the server';
  usePageTitle(title);

  return (
    <AuthLayout title={title}>
      <div role="status" className="text-[15px] leading-[1.45] text-muted">
        <p>
          {gaveUp
            ? 'The server didn’t answer. Check your internet connection and try again.'
            : 'This can take up to a minute. The page opens by itself when the server is ready.'}
        </p>
        <p className="mt-3">If you were signed in, you still are.</p>
      </div>
      {gaveUp ? (
        <button type="button" onClick={retry} className={`${authButton} mt-5`}>
          Try again
        </button>
      ) : (
        <div aria-hidden="true" className="mt-5 h-2 rounded-full bg-brand-soft">
          <div className="h-2 w-1/3 rounded-full bg-brand motion-safe:animate-pulse" />
        </div>
      )}
    </AuthLayout>
  );
}
