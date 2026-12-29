import BrandMark from './BrandMark';

// Shell of the sign in, sign up and change password pages: a blue bar with the logo (no links while
// signed out), then a centred white card. Phone layout first; the bar and the space above the card grow from sm.
export default function AuthLayout({ eyebrow = 'Your workspace', title, subtitle, children, footer }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="flex h-16 items-center bg-brand px-5 sm:h-[72px] sm:px-10 lg:px-[72px]">
        <BrandMark tone="onBlue" />
      </header>

      <main className="px-5 pb-12 pt-[42px] sm:pt-[104px]">
        <div className="mx-auto w-full max-w-[463px] rounded-[20px] border border-line bg-white p-5 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.04em] text-brand-ink">{eyebrow}</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight text-ink">{title}</h1>
          {subtitle && <p className="mt-3 text-[15px] leading-[1.45] text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <p className="mt-6 text-center text-sm text-muted">{footer}</p>}
      </main>
    </div>
  );
}
