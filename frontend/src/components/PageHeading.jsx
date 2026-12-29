// Optional small label, title and subtitle at the top of a page. children = what sits under the text
// (for example the status pills) and, from sm up, to the right of it.
export default function PageHeading({
  eyebrow,
  title = 'Dashboard',
  subtitle = 'Latest water readings.',
  children,
}) {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div>
        {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.04em] text-brand-ink">{eyebrow}</p>}
        <h1
          className={`font-display text-[28px] font-semibold leading-tight text-ink sm:text-4xl ${eyebrow ? 'mt-4 sm:mt-6' : ''}`}
        >
          {title}
        </h1>
        <p className="mt-3 text-base text-muted sm:mt-5">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
