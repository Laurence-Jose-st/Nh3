// Eyebrow, title and subtitle at the top of a page. children = what sits on the right on large screens
// (the "Live" pill, a button) and under the text on phones.
export default function PageHeading({
  eyebrow = 'Monitoring / Live overview',
  title = 'Dashboard',
  subtitle = 'Monitor live readings and device health.',
  children,
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <p className="text-xs font-semibold tracking-wide text-brand uppercase">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink sm:text-4xl lg:text-5xl">{title}</h1>
        <p className="mt-2 text-base text-muted">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
