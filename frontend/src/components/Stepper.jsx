const STEPS = ['Enter code', 'Check device', 'Done'];

// current is 1, 2 or 3
export default function Stepper({ current }) {
  return (
    <div>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {STEPS.map((label, index) => {
          const number = index + 1;
          const done = number < current;
          const active = number === current;
          return (
            <li key={label} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                  done || active ? 'bg-brand text-white' : 'bg-line text-muted'
                }`}
              >
                {done ? '✓' : number}
              </span>
              <span className="hidden text-sm text-muted sm:inline">{label}</span>
              {number < STEPS.length && (
                <span className={`h-0.5 flex-1 ${done ? 'bg-brand' : 'bg-line'}`} aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm font-medium text-ink sm:hidden">
        Step {current} of {STEPS.length}: {STEPS[current - 1]}
      </p>
    </div>
  );
}
