import { Navigate, useLocation } from 'react-router-dom';
import { PageSkeleton } from '../components/Skeleton';
import { useAuth } from './useAuth';

function LoadingScreen() {
  return <PageSkeleton />;
}

// Pages that need a logged-in user
export function RequireAuth({ children }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  // The seeded admin must choose a new password before using the site
  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  // After the first verified sign-in the one-time profile step comes once (it can be skipped).
  // Strictly false: a user object without the field never triggers it.
  if (user.emailVerified && user.profileDone === false && location.pathname !== '/profile/setup') {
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
export function GuestRoute({ children, redirectTo = '/dashboard' }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <LoadingScreen />;
  if (user) {
    const target = (location.state && location.state.from && location.state.from.pathname) || redirectTo;
    return <Navigate to={target} replace />;
  }
  return children;
}
