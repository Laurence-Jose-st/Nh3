import { Navigate, useLocation } from 'react-router-dom';
import ServerWaking from '../components/ServerWaking';
import { PageSkeleton } from '../components/Skeleton';
import { useAuth } from './useAuth';

// Until we know who is signed in. Never the sign-in page: the person may well be signed in.
function LoadingScreen() {
  const { status } = useAuth();
  return status === 'loading' ? <PageSkeleton /> : <ServerWaking />;
}

// Pages that need a logged-in user
export function RequireAuth({ children }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status !== 'ready') return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  // The seeded admin must choose a new password before using the site
  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  // After the first verified sign-in the one-time profile step comes once (it can be skipped).
  // Strictly false: a user object without the field never triggers it.
  // Change password is left alone: the forced change above comes first, and sending it on from here would
  // bounce a new admin between the two pages forever.
  const ownStep = location.pathname === '/profile/setup' || location.pathname === '/change-password';
  if (user.emailVerified && user.profileDone === false && !ownStep) {
    return <Navigate to="/profile/setup" replace state={{ from: location }} />;
  }
  return children;
}

// Admin-only pages. This only hides the page; the backend enforces the role on every admin route.
export function RequireAdmin({ children }) {
  const { user } = useAuth();
  if (!user || user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

// Login and sign up pages: logged-in users are sent on to the app.
// redirectTo is where they go when they did not arrive from another page.
// atOnce = show the page before we know who is signed in, so it also opens while the server is asleep.
export function GuestRoute({ children, redirectTo = '/dashboard', atOnce = false }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status !== 'ready') return atOnce ? children : <LoadingScreen />;
  if (user) {
    const target = (location.state && location.state.from && location.state.from.pathname) || redirectTo;
    return <Navigate to={target} replace />;
  }
  return children;
}
