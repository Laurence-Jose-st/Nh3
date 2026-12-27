// Eyebrow, title and subtitle of the Dashboard. children = the "Live" pill (shown under the text on phones).
export default function PageHeading({ children }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <p className="text-xs font-semibold tracking-wide text-brand uppercase">Monitoring / Live overview</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink sm:text-4xl lg:text-5xl">Dashboard</h1>
        <p className="mt-2 text-base text-muted">Monitor live readings and device health.</p>
      </div>
      {children}
    </div>
  );
}
