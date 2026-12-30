// Optional small label, title and subtitle at the top of a page. children = what sits under the text
// (for example the status pills). compact = tighter space under the title. action = a button shown under the text on a phone and to the right from sm up.
export default function PageHeading({
  eyebrow,
  title = 'Dashboard',
  subtitle = 'Latest water readings.',
  action,
  compact = false,
  children,
}) {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div data-tour="page-heading">
        {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.04em] text-brand-ink">{eyebrow}</p>}
        <h1
          className={`font-display text-[28px] font-semibold leading-tight text-ink sm:text-4xl ${eyebrow ? 'mt-4 sm:mt-6' : ''}`}
        >
          {title}
        </h1>
        <p className={`mt-3 text-base text-muted ${compact ? '' : 'sm:mt-5'}`}>{subtitle}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}
