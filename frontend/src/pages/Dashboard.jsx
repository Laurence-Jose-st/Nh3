import { useAuth } from '../auth/useAuth';

// Placeholder: the real dashboard (sensor cards, status badge, chart) comes with US-04 and US-05.
// Mobile-first: the header stacks on phones and becomes one row from the sm breakpoint up.
export default function Dashboard() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-bold text-teal-700">IoT Sensor Dashboard</span>
          <div className="flex items-center justify-between gap-3 text-sm sm:justify-end">
            <span className="min-w-0 truncate text-slate-700">
              {user.username}
              {user.role === 'admin' && (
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
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Dashboard</h1>
        <p className="mt-2 text-slate-600">
          You are logged in. Sensor cards and the device status will appear here.
        </p>
      </main>
    </div>
  );
}
