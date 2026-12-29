import { Link, NavLink } from 'react-router-dom';
import BrandMark from './BrandMark';
import { APP_NAME } from '../config';
import UserMenu from './UserMenu';

const TABS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/history', label: 'History' },
  { to: '/settings', label: 'Settings' },
];

const tab = ({ isActive }) =>
  `flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
    isActive ? 'bg-brand-soft text-brand-ink' : 'text-muted hover:text-ink'
  }`;

// Mobile-first: logo and account menu on the first row, the three tabs full width on a second row.
// From md up everything sits in one row with the tabs in the middle. NavLink marks the current page (aria-current).
export default function AppHeader() {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:px-6 md:flex-nowrap md:py-3 lg:px-8">
        <Link
          to="/dashboard"
          aria-label={`${APP_NAME}, go to the Dashboard`}
          className="order-1 flex min-h-11 items-center focus-visible:outline-2 focus-visible:outline-brand"
        >
          <BrandMark />
        </Link>
        <nav
          aria-label="Main"
          className="order-3 grid w-full grid-cols-3 gap-2 pb-1 md:order-2 md:flex md:w-auto md:flex-1 md:justify-center md:pb-0"
        >
          {TABS.map((item) => (
            <NavLink key={item.to} to={item.to} className={tab}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="order-2 ml-auto md:order-3 md:ml-0">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
