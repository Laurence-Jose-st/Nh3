const BTN =
  'flex min-h-11 min-w-9 items-center justify-center rounded-lg px-1.5 sm:min-w-11 sm:px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40';

// Page numbers to show: all of them when there are few, otherwise the first, last and the ones around the current page
export function pageItems(page, totalPages) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const wanted = new Set([1, totalPages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => wanted.add(n));
  if (page >= totalPages - 2) [totalPages - 1, totalPages - 2, totalPages - 3].forEach((n) => wanted.add(n));
  const numbers = [...wanted].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const items = [];
  numbers.forEach((n, index) => {
    if (index > 0 && n - numbers[index - 1] > 1) items.push('gap');
    items.push(n);
  });
  return items;
}

// summary = text on the left, for example "1–25 of 1,008"
export default function Pager({ page, totalPages, onChange, summary }) {
  return (
    <nav aria-label="Pagination" className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted" aria-live="polite">
        {summary}
      </p>
      <div className="flex flex-wrap items-center gap-0.5 sm:gap-1">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)} className={`${BTN} text-muted hover:bg-canvas`}>
          <span aria-hidden="true">&lsaquo;</span>
        </button>
        {pageItems(page, totalPages).map((item, index) =>
          item === 'gap' ? (
            <span key={`gap-${index}`} className="px-1 text-muted" aria-hidden="true">
              &hellip;
            </span>
          ) : (
            <button
              key={item}
              type="button"
              aria-label={`Page ${item}`}
              aria-current={item === page ? 'page' : undefined}
              onClick={() => onChange(item)}
              className={`${BTN} ${item === page ? 'bg-brand-soft text-brand-ink' : 'text-muted hover:bg-canvas'}`}
            >
              {item}
            </button>
          )
        )}
        <button type="button" aria-label="Next page" disabled={page >= totalPages} onClick={() => onChange(page + 1)} className={`${BTN} text-muted hover:bg-canvas`}>
          <span aria-hidden="true">&rsaquo;</span>
        </button>
      </div>
    </nav>
  );
}
