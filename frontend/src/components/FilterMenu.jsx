import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

// A funnel button that opens a small menu of choices (one can be selected).
// options = [{ value, label }]. active = tint the button (a filter is on).
export default function FilterMenu({ label, menuLabel, options, value, onChange, active = false }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        if (button.current) button.current.focus();
      }
    }
    function onPointerDown(event) {
      if (wrapper.current && !wrapper.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  return (
    <div ref={wrapper} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex h-11 w-11 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-brand ${
          active ? 'bg-brand-soft text-brand-ink' : 'text-ink hover:bg-canvas'
        }`}
      >
        <Icon name="filter" className="h-5 w-5" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={menuLabel}
          className="absolute right-0 top-full z-10 mt-1 w-48 rounded-xl border border-line bg-white p-1.5 shadow-card"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                if (button.current) button.current.focus();
              }}
              className={`flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                option.value === value ? 'bg-brand-soft text-brand-ink' : 'text-ink hover:bg-canvas'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
