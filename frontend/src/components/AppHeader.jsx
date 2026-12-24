import { Link } from 'react-router-dom';
import { APP_NAME } from '../config';
import { useAuth } from '../auth/useAuth';

// Mobile-first: two stacked rows on phones, one row from the sm breakpoint up.
export default function AppHeader() {
  const { user, logout } = useAuth();
  const isAdmin = user.role === 'admin';

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-4">
          <Link to="/dashboard" className="flex min-h-11 items-center font-bold text-teal-700">
            {APP_NAME}
          </Link>
          <nav aria-label="Main" className="flex items-center gap-4">
            <Link to="/history" className="flex min-h-11 items-center text-sm font-medium text-slate-600 hover:text-teal-700">
              History
            </Link>
            <Link to="/settings" className="flex min-h-11 items-center text-sm font-medium text-slate-600 hover:text-teal-700">
              Settings
            </Link>
            {isAdmin && (
              <Link
                to="/admin/devices"
                className="flex min-h-11 items-center text-sm font-medium text-slate-600 hover:text-teal-700"
              >
                Admin
              </Link>
            )}
          </nav>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm sm:justify-end">
          <span className="min-w-0 truncate text-slate-700">
            {user.username}
            {isAdmin && (
              <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">
                admin
              </span>
            )}
          </span>
          <button
            onClick={logout}
            className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-100"
          >
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
