import { Link } from 'react-router-dom';
import { APP_NAME } from '../config';
import BrandMark from './BrandMark';

// Shell of the sign in, sign up and change password pages: a blue bar with the logo (no links while
// signed out), then a white card. Phone layout first: the card sits near the top. From sm up it is centred
// in the space under the bar. The footer line (for example "New here? Create an account") sits inside the card.
// homeTo = where the logo leads: the landing page for visitors, the Dashboard on pages for signed-in users.
// largeTitle = the bigger title of the Change password frames.
export default function AuthLayout({ title, subtitle, children, footer, homeTo = '/', largeTitle = false }) {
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

      <main className="flex flex-1 items-start justify-center px-5 pb-10 pt-[42px] sm:items-center sm:py-10">
        <div className="w-full max-w-[463px] rounded-[20px] border border-line bg-white p-5 sm:p-8">
          <h1
            className={`font-display font-semibold leading-tight text-ink ${
              largeTitle ? 'text-[26px] sm:text-[36px]' : 'text-[28px] sm:text-[32px]'
            }`}
          >
            {title}
          </h1>
          {subtitle && (
            <p className={`${largeTitle ? 'mt-4' : 'mt-3'} text-[15px] leading-[1.45] text-muted`}>{subtitle}</p>
          )}
          <div className="mt-5">{children}</div>
          {footer && (
            <p className="mt-[18px] border-t border-line pt-6 text-center text-sm text-muted">{footer}</p>
          )}
        </div>
      </main>
    </div>
  );
}
