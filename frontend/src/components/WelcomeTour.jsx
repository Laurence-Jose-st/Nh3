import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { btnPrimary, btnSecondary } from './buttons';
import { tourSteps } from '../lib/tour';
import { useAuth } from '../auth/useAuth';

const PAD = 8; // space between the spotlight edge and the element
const CARD_W = 340; // card width on a wide screen
const WIDE_QUERY = '(min-width: 768px)'; // the "md" breakpoint: the sidebar is visible from here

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

// The copy of the element that is actually on screen (the sidebar exists twice: desktop and phone menu)
function findTarget(name) {
  if (!name) return null;
  const all = document.querySelectorAll(`[data-tour="${name}"]`);
  for (const element of all) if (element.getClientRects().length > 0) return element;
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

// The first-visit tour: dims the page, spotlights one thing at a time and explains it.
// Skip, Escape and Finish all save "done" to the account, so it is not shown again (Profile can restart it).
export default function WelcomeTour({ hasDevice }) {
  const { setOnboardingHidden } = useAuth();
  const wide = useWide();
  const steps = useMemo(() => tourSteps(wide, hasDevice), [wide, hasDevice]); // stable, so measuring does not loop
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  const [rect, setRect] = useState(null); // the spotlighted element, in viewport coordinates
  const [cardPos, setCardPos] = useState(null);
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const step = steps[Math.min(index, steps.length - 1)];

  const close = useCallback(() => {
    setOpen(false);
    // The tour is closed at once; if saving fails it simply shows again next time
    setOnboardingHidden(true).catch(() => {});
  }, [setOnboardingHidden]);

  // Switching between phone and wide layouts changes the steps: start over rather than land on the wrong one
  useEffect(() => setIndex(0), [wide]);

  // Measure the target (and place the card) now and whenever the page moves
  const measure = useCallback(() => {
    const element = findTarget(step.target);
    const box = element ? element.getBoundingClientRect() : null;
    setRect(box ? { top: box.top, left: box.left, right: box.right, bottom: box.bottom, width: box.width, height: box.height } : null);
  }, [step]);

  useLayoutEffect(() => {
    const element = findTarget(step.target);
    if (element) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Bring it into view; on a phone keep it in the upper part, away from the card at the bottom
      element.scrollIntoView({ block: wide ? 'center' : 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, wide, measure]);

  useLayoutEffect(() => {
    if (wide && cardRef.current) setCardPos(placeCard(rect, cardRef.current.offsetHeight));
  }, [rect, wide, index]);

  // Focus starts on Next; Escape skips; Tab stays inside the card
  useEffect(() => {
    const before = document.activeElement;
    if (nextRef.current) nextRef.current.focus();
    return () => {
      if (before && before.focus && document.contains(before)) before.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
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
  }, [close]);

  if (!open) return null;

  const isFirst = index === 0;
  const isLast = index >= steps.length - 1;
  const cardStyle = wide ? { width: CARD_W, ...(cardPos || { left: -9999, top: 0 }) } : undefined;

  return (
    <div className="fixed inset-0 z-50">
      {/* Takes clicks so the page behind cannot be used during the tour */}
      <div className="absolute inset-0" aria-hidden="true" />
      {rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl ring-4 ring-sun transition-all duration-200 motion-reduce:transition-none"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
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
        className={
          wide
            ? 'fixed rounded-[20px] border border-line bg-white p-5 shadow-xl'
            : 'fixed inset-x-4 bottom-4 rounded-[20px] border border-line bg-white p-5 shadow-xl'
        }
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

        <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            ref={nextRef}
            type="button"
            className={`${btnPrimary} w-full sm:flex-1`}
            onClick={isLast ? close : () => setIndex(index + 1)}
          >
            {isLast ? 'Finish' : isFirst ? 'Start tour' : 'Next'}
          </button>
          {isLast && !hasDevice && (
            <Link to="/add-device" onClick={close} className={`${btnSecondary} w-full sm:flex-1`}>
              Add device
            </Link>
          )}
          {!isFirst && (
            <button type="button" className={`${btnSecondary} w-full sm:flex-1`} onClick={() => setIndex(index - 1)}>
              Back
            </button>
          )}
        </div>
        {!isLast && (
          <button
            type="button"
            onClick={close}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-semibold text-brand-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Skip tour
          </button>
        )}
      </div>
    </div>
  );
}
