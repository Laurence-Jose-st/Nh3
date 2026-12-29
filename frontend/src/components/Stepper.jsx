const STEPS = ['Enter code', 'Check device', 'Done'];

// Three tiles, the current one tinted. current is 1, 2 or 3
export default function Stepper({ current }) {
  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Progress">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const active = number === current;
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className={`rounded-xl px-3 py-2.5 sm:px-3 sm:py-3 ${active ? 'bg-brand-soft' : 'bg-canvas'}`}
          >
            <span className={`block text-xs font-medium ${active ? 'text-brand-ink' : 'text-muted'}`}>
              {String(number).padStart(2, '0')}
            </span>
            <span className="mt-0.5 block text-xs font-semibold text-ink sm:text-sm sm:mt-1">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
