import { Link } from 'react-router-dom';
import { APP_NAME } from '../config';
import BrandMark from './BrandMark';
import { authLinkBlock } from './authStyles';

// Shell of the sign in, sign up and other account pages: a blue bar with the logo (no links while
// signed out), then a white card. The card always sits at the top, at the same distance under the bar, so the
// title stays in the same place when moving between these pages (a card centred in the window jumps around,
// and on a phone it would move when the keyboard opens). The footer line (for example "New here? Create an
// account") sits inside the card.
// homeTo = where the logo leads: the landing page for visitors, the Dashboard on pages for signed-in users.
// wide = a wider card, for a page with text to read. privacyLink = a link to the Privacy page under the card.
export default function AuthLayout({ title, subtitle, children, footer, homeTo = '/', wide = false, privacyLink = false }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="flex h-16 shrink-0 items-center bg-brand px-5 sm:h-[72px] sm:px-10 lg:px-[72px]">
        <Link
          to={homeTo}
          aria-label={`${APP_NAME}, ${homeTo === '/' ? 'home' : 'go to the Dashboard'}`}
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <BrandMark tone="onBlue" />
        </Link>
      </header>

      <main className="flex flex-1 flex-col items-center px-5 pb-10 pt-16 sm:pt-12">
        <div className={`w-full ${wide ? 'max-w-[760px]' : 'max-w-[463px]'} rounded-[20px] border border-line bg-white p-5 sm:p-8`}>
          <h1 className="font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">{title}</h1>
          {subtitle && <p className="mt-3 text-[15px] leading-[1.45] text-muted">{subtitle}</p>}
          <div className="mt-5">{children}</div>
          {footer && (
            <p className="mt-[18px] border-t border-line pt-6 text-center text-sm text-muted">{footer}</p>
          )}
        </div>
        {privacyLink && (
          <Link to="/privacy" className={`${authLinkBlock} mt-3 px-2 text-sm`}>
            Privacy
          </Link>
        )}
      </main>
    </div>
  );
}
