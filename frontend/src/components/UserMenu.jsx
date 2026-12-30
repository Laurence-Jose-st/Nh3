import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from './Avatar';
import Icon from './Icon';
import SignOutDialog from './SignOutDialog';
import { useAuth } from '../auth/useAuth';

const ITEM =
  'flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand';

// Avatar button that opens a small panel: Add device, Admin, Change password, Log out.
export default function UserMenu() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const wrapper = useRef(null);
  const button = useRef(null);
  const isAdmin = user.role === 'admin';
  const shownName = user.displayName || user.email;

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (wrapper.current && !wrapper.current.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        if (button.current) button.current.focus();
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="user-menu"
        aria-label={`Account menu for ${user.email}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-2 rounded-full pr-2 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand"
      >
        <Avatar avatar={user.avatar} size="h-9 w-9" />
        <span className="hidden max-w-40 truncate text-sm font-semibold text-ink sm:inline">{shownName}</span>
        <Icon name="chevron" className="h-4 w-4 text-muted" />
      </button>

      {open && (
        <div
          id="user-menu"
          className="absolute right-0 z-20 mt-2 w-60 rounded-xl border border-line bg-white p-1.5 shadow-card"
        >
          <p className="px-3 py-2 text-xs text-muted">
            Signed in as <span className="break-words font-semibold text-ink">{user.email}</span>
            {isAdmin && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-brand-ink">admin</span>}
          </p>
          <Link to="/add-device" className={ITEM} onClick={() => setOpen(false)}>
            Add device
          </Link>
          {isAdmin && (
            <Link to="/admin/devices" className={ITEM} onClick={() => setOpen(false)}>
              Admin: devices
            </Link>
          )}
          <Link to="/profile" className={ITEM} onClick={() => setOpen(false)}>
            Profile
          </Link>
          <Link to="/change-password" className={ITEM} onClick={() => setOpen(false)}>
            Change password
          </Link>
          <button
            type="button"
            className={ITEM}
            onClick={() => {
              setOpen(false);
              setConfirmingSignOut(true);
            }}
          >
            Log out
          </button>
        </div>
      )}
      {confirmingSignOut && <SignOutDialog onClose={() => setConfirmingSignOut(false)} />}
    </div>
  );
}
