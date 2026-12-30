import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { btnPrimary, btnSecondary } from './buttons';
import { tourSteps } from '../lib/tour';
import { useAuth } from '../auth/useAuth';

const PAD = 8; // space between the spotlight edge and the element
const CARD_W = 340; // card width on a wide screen
const WIDE_QUERY = '(min-width: 768px)'; // the "md" breakpoint: the sidebar is visible from here
const WAIT_MS = 1500; // how long a step waits for its element to appear before showing a centred card

const TourContext = createContext({ start() {}, autoStart() {}, menuOpen: false });

// menuOpen: true while a step on a phone needs the Menu open (the Menu shows itself, the person does not tap it).
// start(): begin the tour now. autoStart(): begin it only once per visit to the site (used by the Dashboard
// for first-time users). Pages outside a provider get do-nothing versions, so they still render in tests.
export function useTour() {
  return useContext(TourContext);
}

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    const onChange = () => setWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return wide;
}

// The first element that is on screen from a list of data-tour names (the sidebar exists twice: desktop and phone menu)
function findTarget(names) {
  for (const name of names) {
    for (const element of document.querySelectorAll(`[data-tour="${name}"]`)) {
      if (element.getClientRects().length > 0) return element;
    }
  }
  return null;
}

// Where the card goes on a wide screen: beside the sidebar items, otherwise under (or over) the element
function placeCard(rect, height) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  if (!rect) return { left: (vw - CARD_W) / 2, top: Math.max(16, (vh - height) / 2) };
  const gap = PAD + 12;
  if (rect.right + gap + CARD_W <= vw - 16 && rect.width < vw / 2) {
    return { left: rect.right + gap, top: clamp(rect.top, 16, vh - height - 16) };
  }
  const left = clamp(rect.left, 16, vw - CARD_W - 16);
  if (rect.bottom + gap + height <= vh - 16) return { left, top: rect.bottom + gap };
  if (rect.top - gap - height >= 16) return { left, top: rect.top - gap - height };
  return { left, top: vh - height - 16 };
}

const rectOf = (element) => {
  const box = element.getBoundingClientRect();
  return { top: box.top, left: box.left, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
};

const sameRect = (a, b) =>
  a === b || (a && b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

// Lives above the pages, so the tour carries on while it moves from page to page.
export function TourProvider({ children }) {
  const { user, setOnboardingHidden } = useAuth();
  const [run, setRun] = useState(0); // a new number starts a fresh tour at step 1
  const [active, setActive] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const shownThisVisit = useRef(false);

  const start = useCallback(() => {
    shownThisVisit.current = true;
    setRun((n) => n + 1);
    setActive(true);
  }, []);
  const autoStart = useCallback(() => {
    if (shownThisVisit.current) return;
    start();
  }, [start]);
  const close = useCallback(() => {
    setActive(false);
    // Closed at once; if saving fails the tour simply shows again next time
    setOnboardingHidden(true).catch(() => {});
  }, [setOnboardingHidden]);

  const value = useMemo(() => ({ start, autoStart, menuOpen }), [start, autoStart, menuOpen]);
  return (
    <TourContext.Provider value={value}>
      {children}
      {active && user && <TourOverlay key={run} onClose={close} onMenu={setMenuOpen} />}
    </TourContext.Provider>
  );
}

// The dimmed page, the spotlight and the card
function TourOverlay({ onClose, onMenu }) {
  const wide = useWide();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const steps = useMemo(() => tourSteps(wide), [wide]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null); // the spotlighted element, in viewport coordinates
  const [waited, setWaited] = useState(false); // gave up waiting for the element
  const [cardPos, setCardPos] = useState(null);
  const [cardAtTop, setCardAtTop] = useState(false); // phone only: the card moves up when the target is low on the screen
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const scrolledFor = useRef(null);
  const step = steps[Math.min(index, steps.length - 1)];
  const onPage = pathname === step.path;
  const hasTarget = step.targets.length > 0;
  // The card shows once we are on the step's page and its element has been found (or we stopped waiting)
  const ready = onPage && (!hasTarget || rect !== null || waited);

  // Steps that point into the phone Menu open it; it closes again when the step (or the tour) ends
  useEffect(() => {
    onMenu(Boolean(step.menu) && !wide);
    return () => onMenu(false);
  }, [step.menu, wide, onMenu]);

  // Go to the step's page
  useEffect(() => {
    if (!onPage) navigate(step.path);
  }, [onPage, step.path, navigate]);

  // A new step starts waiting again
  useEffect(() => {
    setWaited(false);
    setRect(null);
    scrolledFor.current = null;
    if (!hasTarget) return undefined;
    const timer = setTimeout(() => setWaited(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [index, wide, hasTarget]);

  // Find the element, keep measuring it (the page loads data, scrolls and resizes), scroll it into view once
  const measure = useCallback(() => {
    if (!onPage || !hasTarget) return;
    const element = findTarget(step.targets);
    if (!element) {
      setRect((old) => (old === null ? old : null));
      return;
    }
    if (scrolledFor.current !== step.id) {
      scrolledFor.current = step.id;
      if (step.menu) return setRect(rectOf(element)); // the Menu is already in view
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // On a phone keep it in the upper part, away from the card at the bottom
      element.scrollIntoView({ block: wide ? 'center' : 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
    const next = rectOf(element);
    setRect((old) => (sameRect(old, next) ? old : next));
  }, [onPage, hasTarget, step, wide]);

  useLayoutEffect(() => {
    measure();
    const timer = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure]);

  useLayoutEffect(() => {
    if (!ready || !cardRef.current) return;
    const height = cardRef.current.offsetHeight;
    if (wide) setCardPos(placeCard(rect, height));
    else setCardAtTop(Boolean(rect) && rect.bottom + PAD > window.innerHeight - height - 16);
  }, [rect, wide, ready, index]);

  // Focus starts on Next and comes back to where it was at the end
  useEffect(() => {
    const before = document.activeElement;
    if (nextRef.current) nextRef.current.focus();
    return () => {
      if (before && before.focus && document.contains(before)) before.focus();
    };
  }, [ready]);

  const finish = useCallback(() => {
    // Always end on the Dashboard, wherever the tour was skipped
    if (window.location.pathname !== '/dashboard') navigate('/dashboard');
    onClose();
  }, [navigate, onClose]);

  // Escape skips; Tab stays inside the card
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        finish();
      } else if (event.key === 'Tab' && cardRef.current) {
        const items = [...cardRef.current.querySelectorAll('button, a[href]')].filter((el) => !el.disabled);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (!cardRef.current.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [finish]);

  const isFirst = index === 0;
  const isLast = index >= steps.length - 1;
  const cardStyle = wide ? { width: CARD_W, ...(cardPos || { left: -9999, top: 0 }) } : undefined;
  const spot = ready ? rect : null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Takes clicks so the page behind cannot be used during the tour */}
      <div className="absolute inset-0" aria-hidden="true" />
      {spot ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl transition-all duration-200 motion-reduce:transition-none"
          style={{
            top: spot.top - PAD,
            left: spot.left - PAD,
            width: spot.width + PAD * 2,
            height: spot.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgba(15, 42, 82, 0.72)',
          }}
        />
      ) : (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-ink/70" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        style={cardStyle}
        className={`fixed rounded-[20px] border border-line bg-white p-5 shadow-xl ${wide ? '' : cardAtTop ? 'inset-x-4 top-20' : 'inset-x-4 bottom-4'} ${
          ready ? '' : 'invisible'
        }`}
      >
        <p className="text-xs font-medium uppercase tracking-[0.04em] text-muted">
          Step {index + 1} of {steps.length}
        </p>
        {/* Read out again whenever the step changes, because focus stays on the button */}
        <div aria-live="polite">
          <h2 id="tour-title" className="mt-1 font-display text-xl font-semibold leading-tight text-ink">
            {step.title}
          </h2>
          <p id="tour-body" className="mt-2 text-sm leading-6 text-muted">
            {step.body}
          </p>
        </div>

        <div className="mt-4 flex flex-row-reverse gap-2">
          <button
            ref={nextRef}
            type="button"
            className={`${btnPrimary} flex-1`}
            onClick={isLast ? finish : () => setIndex(index + 1)}
          >
            {isLast ? 'Finish' : isFirst ? 'Start tour' : 'Next'}
          </button>
          {!isFirst && (
            <button type="button" className={`${btnSecondary} flex-1`} onClick={() => setIndex(index - 1)}>
              Back
            </button>
          )}
        </div>
        {!isLast && (
          <button
            type="button"
            onClick={finish}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-semibold text-brand-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Skip tour
          </button>
        )}
      </div>
    </div>
  );
}
