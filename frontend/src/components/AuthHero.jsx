import { DASHED_LINE, MAIN_LINE } from './heroPaths';

// The dark panel beside the sign in card. It is decoration only (hidden from screen readers) and
// only shown from the lg breakpoint up, so phones get just the form.
export default function AuthHero() {
  return (
    <aside aria-hidden="true" className="relative hidden overflow-hidden bg-panel lg:block">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgb(112 228 193 / 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgb(112 228 193 / 0.05) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <span className="absolute left-14 top-[58px] inline-flex items-center gap-2 rounded-full bg-panel-pill px-3 py-[7px] text-[10px] font-bold uppercase tracking-[0.05em] text-mint-text">
        <span className="h-[7px] w-[7px] rounded-full bg-mint-dot" />
        Live device telemetry
      </span>

      <div className="absolute left-14 right-14 top-[23.4%]">
        <p className="text-[clamp(2.25rem,3.6vw,3.25rem)] font-bold leading-[1.3] tracking-[-0.02em] text-white">
          Know what’s happening
          <br />
          in the field.
        </p>
        <p className="mt-4 max-w-[680px] text-base text-hero-sub">
          Monitor readings in real time, spot trends, and catch out-of-range values from anywhere.
        </p>
      </div>

      <svg className="absolute inset-x-0 bottom-[25%] h-auto w-full" viewBox="0 0 790 390" fill="none">
        <defs>
          <linearGradient id="hero-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#70e4c1" stopOpacity="0.18" />
            <stop offset="1" stopColor="#70e4c1" stopOpacity="0.05" />
          </linearGradient>
        </defs>
        <path d={`${MAIN_LINE} L790 390 L0 390 Z`} fill="url(#hero-area)" />
        <path d={DASHED_LINE} stroke="#80c7b6" strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="5 6" />
        <path d={MAIN_LINE} stroke="#70e4c1" strokeWidth="3" strokeLinecap="round" />
        <line x1="584" y1="147" x2="584" y2="375" stroke="#6bceb3" strokeOpacity="0.6" strokeDasharray="3 5" />
        <circle cx="584" cy="147" r="13" fill="#71dfc2" fillOpacity="0.2" />
        <circle cx="584" cy="147" r="5" fill="#b9fae6" />
        <circle cx="304" cy="260" r="4" fill="#b9fae6" />
      </svg>

      <ul className="absolute bottom-14 left-14 flex gap-4 text-[11px] font-bold uppercase tracking-[0.06em] text-hero-label">
        <li>Temperature</li>
        <li>Humidity</li>
        <li>pH</li>
        <li>Ammonia</li>
      </ul>
    </aside>
  );
}
