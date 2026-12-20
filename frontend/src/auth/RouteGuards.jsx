import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth';

function LoadingScreen() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 text-slate-500">
      Loading...
    </div>
  );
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
  return children;
}

// Login and sign up pages: logged-in users are sent on to the app
export function GuestRoute({ children }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <LoadingScreen />;
  if (user) {
    // Later this will point new users to the Add Device page
    const target = (location.state && location.state.from && location.state.from.pathname) || '/dashboard';
    return <Navigate to={target} replace />;
  }
  return children;
}
