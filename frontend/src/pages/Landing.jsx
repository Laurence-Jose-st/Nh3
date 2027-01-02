import { Link } from 'react-router-dom';
import BrandMark from '../components/BrandMark';
import { LogoMark } from '../components/Logo';
import Icon from '../components/Icon';
import { btnAccent } from '../components/buttons';
import { APP_NAME } from '../config';
import { usePageTitle } from '../hooks/usePageTitle';

// White button on the blue background (header and hero)
const WHITE_BTN =
  'inline-flex h-11 items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const NAV_LINK =
  'flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const EYEBROW = 'text-xs font-bold uppercase tracking-[0.04em] text-brand-ink';
const H2 = 'mt-4 font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-4xl';
// The same content width as the frames: 1296 px, 72 px of space on each side at 1440 px
const WRAP = 'mx-auto w-full max-w-[1296px] px-5 sm:px-8 xl:px-0';

const STEPS = [
  { icon: 'sensor', title: 'Connect', text: 'Pair a sensor using its device code.' },
  { icon: 'trend', title: 'Monitor', text: 'Track ammonia, pH, temperature and humidity.' },
  { icon: 'bell', title: 'Get alerts', text: 'See when readings need your attention.' },
];

const BENEFITS = [
  { icon: 'calendar', title: 'Trends and history', text: 'See how readings change and export a CSV.' },
  { icon: 'sensor', title: 'Device visibility', text: 'Check which sensors are online or offline.' },
];

// Made-up values for the picture in the hero: ammonia over six hours, in mg/L (axis 0 to 0.5)
const SAMPLE = [0.12, 0.15, 0.145, 0.175, 0.165, 0.22, 0.18, 0.18];
const AXIS_MAX = 0.5;
const points = SAMPLE.map((value, index) => ({
  x: (index / (SAMPLE.length - 1)) * 100,
  y: 100 - (value / AXIS_MAX) * 100,
}));
const LINE = points.map((p) => `${p.x},${p.y}`).join(' ');
const AREA = `0,100 ${LINE} 100,100`;
const LAST_Y = points[points.length - 1].y;

// The "Water snapshot" card. It is a picture, not live data, and says so.
function Snapshot() {
  return (
    <div className="rounded-[20px] bg-white p-5 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Water snapshot</h2>
          <p className="mt-1 text-xs text-muted">Illustrative preview</p>
        </div>
        <span className="inline-flex h-[26px] shrink-0 items-center rounded-full bg-brand-soft px-3 text-[13px] font-semibold text-brand-ink">
          Sample data
        </span>
      </div>

      <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-display text-5xl font-semibold leading-none text-ink">0.18</span>
        <span className="text-sm font-medium text-muted">mg/L</span>
        <span className="ml-1 inline-flex h-[26px] items-center rounded-full bg-ok-bg px-3 text-[13px] font-semibold text-ok-text">
          Normal
        </span>
      </p>

      <div
        role="img"
        aria-label="Illustrative chart of ammonia from 6 AM to 12 PM, staying between 0.12 and 0.22 mg/L"
        className="mt-5 flex gap-3"
      >
        <div aria-hidden="true" className="flex h-[108px] flex-col justify-between text-[11px] leading-none text-muted">
          <span>0.50</span>
          <span>0.25</span>
          <span>0.00</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-[108px]">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
              {[0, 50, 100].map((y) => (
                <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              ))}
              <polygon points={AREA} fill="var(--color-brand-soft)" opacity="0.9" />
              <polyline points={LINE} fill="none" stroke="var(--color-brand)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            <span
              aria-hidden="true"
              className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand ring-2 ring-white"
              style={{ left: '100%', top: `${LAST_Y}%` }}
            />
          </div>
          <div aria-hidden="true" className="mt-2 flex justify-between text-[11px] leading-none text-muted">
            <span>6 AM</span>
            <span>8 AM</span>
            <span>10 AM</span>
            <span>12 PM</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// The home page for visitors who are not signed in (signed-in users are sent to the Dashboard in App.jsx).
// Phone layout first; the hero splits into text and the snapshot card from lg up.
export default function Landing() {
  usePageTitle('Water quality monitoring');

  return (
    <div id="top" className="min-h-dvh bg-canvas">
      <div className="bg-brand">
        <header className={`${WRAP} flex h-[72px] items-center justify-between sm:h-20`}>
          <Link
            to="/"
            aria-label={`${APP_NAME}, home`}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <BrandMark tone="onBlue" large />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-2 sm:gap-4">
            <a href="#how-it-works" className={NAV_LINK}>
              About
            </a>
          </nav>
        </header>

        <section aria-labelledby="hero-heading" className={`${WRAP} grid gap-8 pb-8 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_480px] lg:items-center lg:gap-12 lg:pb-[52px] lg:pt-[72px]`}>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.04em] text-white">Water monitoring</p>
            <h1
              id="hero-heading"
              className="mt-4 font-display text-[40px] font-semibold leading-[1.2] tracking-[-0.02em] text-white sm:text-6xl sm:leading-[1.17] lg:text-[64px]"
            >
              Know your water's ammonia level
            </h1>
            <p className="mt-5 max-w-[740px] text-base leading-[1.5] text-white sm:text-lg">
              See ammonia and other water readings in one place, and get alerted when they need your attention.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/signup" className={btnAccent}>
                Create an account
              </Link>
              <Link to="/add-device" className={WHITE_BTN}>
                Add device
              </Link>
            </div>
          </div>
          <Snapshot />
        </section>
      </div>

      <main>
        <section id="how-it-works" aria-labelledby="how-heading" className={`${WRAP} pt-12 sm:pt-14`}>
          <p className={EYEBROW}>Get started</p>
          <h2 id="how-heading" className={H2}>
            How it works
          </h2>
          <ol className="mt-6 grid gap-3 sm:mt-8 md:grid-cols-3 md:gap-4">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-[20px] border border-line bg-white p-5">
                <div className="flex items-start justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                    <Icon name={step.icon} className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold text-brand-ink" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-xl font-semibold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="clarity-heading" className={`${WRAP} pb-8 pt-12 sm:pt-[82px]`}>
          <p className={EYEBROW}>Built for clarity</p>
          <h2 id="clarity-heading" className={H2}>
            Readings you can act on
          </h2>
          <ul className="mt-6 grid gap-3 sm:mt-8 md:grid-cols-2 md:gap-4">
            {BENEFITS.map((item) => (
              <li key={item.title} className="flex items-start gap-4 rounded-2xl bg-brand-soft px-5 py-4">
                <span className="mt-1 text-brand">
                  <Icon name={item.icon} className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1 text-sm text-muted">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="bg-brand">
        <div className={`${WRAP} py-6`}>
          <div className="flex items-center justify-between gap-4">
            <LogoMark className="h-[52px] w-auto shrink-0" />
            <nav aria-label="Footer" className="flex flex-wrap items-center justify-end gap-x-2 sm:gap-x-4">
              <a href="#top" className={NAV_LINK}>
                Home
              </a>
              <a href="#how-it-works" className={NAV_LINK}>
                About
              </a>
              <Link to="/login" className={NAV_LINK}>
                Sign in
              </Link>
              <Link to="/privacy" className={NAV_LINK}>
                Privacy
              </Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
