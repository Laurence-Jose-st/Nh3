import AuthHero from './AuthHero';
import BrandMark from './BrandMark';

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="2" />
      <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" />
    </svg>
  );
}

// Sign in design: the form on the left, a dark panel on the right from lg up.
// Mobile-first: on phones there is only the form column.
export default function AuthLayout({ eyebrow = 'Sensor monitoring', title, subtitle, children, footer }) {
  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[45fr_55fr]">
      <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-[52px] lg:py-[42px]">
        <header>
          <BrandMark />
        </header>

        <main className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-[412px] rounded-[18px] border border-line bg-white p-6 shadow-card lg:p-8">
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-brand">{eyebrow}</p>
            <h1 className="mt-2 text-[30px] font-bold leading-tight tracking-tight text-ink lg:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
            {footer && <p className="mt-5 text-center text-[13px] text-muted">{footer}</p>}
          </div>
        </main>

        <p className="flex items-center gap-2 text-xs text-muted">
          <LockIcon />
          Secure workspace access
        </p>
      </div>

      <AuthHero />
    </div>
  );
}
