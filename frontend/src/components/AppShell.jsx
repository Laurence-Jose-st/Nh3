import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import Avatar from './Avatar';
import BrandMark from './BrandMark';
import DeviceSelect from './DeviceSelect';
import Icon from './Icon';
import SignOutDialog from './SignOutDialog';
import VerifyBanner from './VerifyBanner';
import { APP_NAME } from '../config';
import { useAuth } from '../auth/useAuth';
import { useTour } from './TourProvider';

const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand';

const link = ({ isActive }) => `${ROW} ${isActive ? 'bg-brand-soft text-brand-ink' : 'text-ink hover:bg-canvas'}`;

const LABEL = 'px-3 text-xs font-medium uppercase tracking-[0.04em] text-muted';

// The sidebar: pages, the device picker (only with two or more devices), then the account links.
// onNavigate closes the phone menu after a tap.
function SidebarContent({ devices, selectedCode, onSelectDevice, onNavigate }) {
  const { user, setOnboardingHidden } = useAuth();
  const { start: startTour } = useTour();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const isAdmin = user.role === 'admin';
  const { pathname } = useLocation();
  // The Devices page, a device's settings and the setup steps all belong to "Devices"
  const devicesLink = ({ isActive }) =>
    `${ROW} ${isActive || pathname.startsWith('/add-device') ? 'bg-brand-soft text-brand-ink' : 'text-ink hover:bg-canvas'}`;
  // Shows the welcome tour again: it saves the choice, then walks through the pages from the Dashboard
  async function takeTour() {
    try {
      await setOnboardingHidden(false);
    } catch {
      return; // could not save: do not start a tour that would come back by itself
    }
    if (onNavigate) onNavigate();
    startTour();
  }
  const showPicker = Array.isArray(devices) && devices.length > 1;

  return (
    <div className="flex min-h-full flex-col gap-4">
      <nav aria-label="Main" className="space-y-1.5">
        <p className={`${LABEL} pb-1`}>Workspace</p>
        <NavLink to="/dashboard" data-tour="nav-dashboard" className={link} onClick={onNavigate}>
          <Icon name="grid" className="h-4 w-4" />
          Dashboard
        </NavLink>
        <NavLink to="/history" data-tour="nav-history" className={link} onClick={onNavigate}>
          <Icon name="calendar" className="h-4 w-4" />
          History
        </NavLink>
        <NavLink to="/alerts" data-tour="nav-alerts" className={link} onClick={onNavigate}>
          <Icon name="bell" className="h-4 w-4" />
          Alerts
        </NavLink>
        <NavLink to="/devices" data-tour="nav-devices" className={devicesLink} onClick={onNavigate}>
          <Icon name="sensor" className="h-4 w-4" />
          Devices
        </NavLink>
        {isAdmin && (
          <NavLink to="/admin/devices" className={link} onClick={onNavigate}>
            <Icon name="sensor" className="h-4 w-4" />
            Admin Devices
          </NavLink>
        )}
      </nav>

      {showPicker && (
        <div className="border-t border-line pt-4">
          <DeviceSelect devices={devices} value={selectedCode} onChange={onSelectDevice} />
        </div>
      )}

      <div className="mt-auto space-y-1.5 border-t border-line pt-4">
        {!isAdmin && (
          <button type="button" data-tour="nav-tour" className={`${ROW} text-ink hover:bg-canvas`} onClick={takeTour}>
            <Icon name="help" className="h-4 w-4" />
            Take the tour
          </button>
        )}
        {/* The picture and name lead to the Profile page */}
        <NavLink
          to="/profile"
          data-tour="nav-profile"
          onClick={onNavigate}
          aria-label={`${user.displayName ? `${user.displayName} ${user.email}` : `Signed in as ${user.email}`}, open profile`}
          className={({ isActive }) =>
            `flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-brand ${
              isActive ? 'bg-brand-soft' : 'hover:bg-canvas'
            }`
          }
        >
          <Avatar avatar={user.avatar} size="h-9 w-9" />
          <span className="min-w-0 flex-1 text-xs text-muted">
            {user.displayName ? (
              <>
                <span className="block break-words text-sm font-semibold text-ink">{user.displayName}</span>
                <span className="block break-words">{user.email}</span>
              </>
            ) : (
              <>
                Signed in as <span className="break-words font-semibold text-ink">{user.email}</span>
              </>
            )}
          </span>
          <Icon name="chevron" className="h-4 w-4 shrink-0 -rotate-90 text-muted" />
        </NavLink>
        <button type="button" className={`${ROW} text-ink hover:bg-canvas`} onClick={() => setConfirmingSignOut(true)}>
          <Icon name="logout" className="h-4 w-4" />
          Sign out
        </button>
      </div>
      {confirmingSignOut && <SignOutDialog onClose={() => setConfirmingSignOut(false)} />}
    </div>
  );
}

// The page frame of the signed-in app: blue bar on top, sidebar on the left from md up,
// and on a phone a "Menu" button that opens the same sidebar as a panel under the bar.
// devices, selectedCode and onSelectDevice are optional: pass them on pages that have a device picker.
export default function AppShell({ children, devices, selectedCode, onSelectDevice }) {
  const { user } = useAuth();
  const { menuOpen: tourMenu } = useTour();
  const [menuOpenByHand, setMenuOpenByHand] = useState(false);
  // A tour step on a phone can open the Menu for the person
  const menuOpen = menuOpenByHand || tourMenu;
  const setMenuOpen = setMenuOpenByHand;
  const menuButton = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onKeyDown(event) {
      // A dialog opened from the menu (Sign out) takes the Escape key first; the menu stays open behind it
      if (event.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) {
        setMenuOpen(false);
        if (menuButton.current) menuButton.current.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const sidebar = { devices, selectedCode, onSelectDevice };

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-brand px-5 sm:h-[72px] md:px-8">
        <Link
          to="/dashboard"
          aria-label={`${APP_NAME}, go to the Dashboard`}
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <BrandMark tone="onBlue" />
        </Link>
        <button
          ref={menuButton}
          data-tour="menu"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:hidden"
        >
          <Icon name={menuOpen ? 'close' : 'menu'} className="h-5 w-5" />
          Menu
        </button>
      </header>

      {menuOpen && (
        <>
          {/* A drawer from the left, under the blue bar; the page stays visible, dimmed, and a tap on it closes the Menu */}
          <div
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className="fixed inset-x-0 bottom-0 top-16 z-20 bg-ink/40 sm:top-[72px] md:hidden"
          />
          <aside
            id="mobile-menu"
            aria-label="Menu"
            className="drawer-in fixed bottom-0 left-0 top-16 z-20 w-[min(18rem,80vw)] overflow-y-auto bg-white p-4 shadow-xl sm:top-[72px] md:hidden"
          >
            <SidebarContent {...sidebar} onNavigate={() => setMenuOpen(false)} />
          </aside>
        </>
      )}

      <div className="md:flex">
        <aside aria-label="Sidebar" className="hidden w-[232px] shrink-0 border-r border-line bg-white p-4 md:sticky md:top-[72px] md:block md:h-[calc(100dvh-72px)] md:overflow-y-auto">
          <SidebarContent {...sidebar} />
        </aside>
        <main className="min-w-0 flex-1 px-5 pb-12 pt-8 sm:px-6 md:px-8 md:pt-10">
          {user && user.emailVerified === false && <VerifyBanner />}
          {children}
        </main>
      </div>
    </div>
  );
}
