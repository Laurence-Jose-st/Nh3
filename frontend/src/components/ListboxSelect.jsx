import { useEffect, useId, useRef, useState } from 'react';
import Icon from './Icon';

// A dropdown that looks like the rest of the app, in place of the browser's own list.
// Works like a native select for keyboard and screen reader users:
//   - Enter, Space or the arrow keys open it; the chosen option gets the focus
//   - Up and Down move, Home and End jump, a letter jumps to the next option that starts with it
//   - Enter or Space chooses, Escape closes (the focus goes back to the button), Tab closes
// variant "field": the label sits above a full-width box. variant "inline": the label sits inside the box.
export default function ListboxSelect({ label, id, value, onChange, options, variant = 'field', className = '' }) {
  const [open, setOpen] = useState(false);
  const generated = useId();
  const baseId = id || generated;
  const labelId = `${baseId}-label`;
  const valueId = `${baseId}-value`;
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const optionRefs = useRef([]);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex];

  // Opening puts the focus on the chosen option
  useEffect(() => {
    if (open && optionRefs.current[selectedIndex]) optionRefs.current[selectedIndex].focus();
    // only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (wrapper.current && !wrapper.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus && trigger.current) trigger.current.focus();
  }

  function choose(index) {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close();
  }

  function focusOption(index) {
    const next = Math.min(options.length - 1, Math.max(0, index));
    if (optionRefs.current[next]) optionRefs.current[next].focus();
  }

  function onTriggerKeyDown(event) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      setOpen(true);
    }
  }

  function onListKeyDown(event) {
    const current = optionRefs.current.findIndex((node) => node === document.activeElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusOption(current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusOption(current - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusOption(0);
        break;
      case 'End':
        event.preventDefault();
        focusOption(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (current >= 0) choose(current);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case 'Tab':
        close(false);
        break;
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const letter = event.key.toLowerCase();
          const order = [...options.keys()];
          const start = current + 1;
          const next = [...order.slice(start), ...order.slice(0, start)].find((index) => options[index].label.toLowerCase().startsWith(letter));
          if (next !== undefined) focusOption(next);
        }
    }
  }

  const inline = variant === 'inline';
  const triggerClass = inline
    ? 'flex h-11 w-full items-center gap-2 rounded-xl border border-field bg-white pl-3 pr-9 text-left text-sm'
    : 'mt-1 flex min-h-[46px] w-full items-center rounded-[9px] border border-field bg-white py-2.5 pl-3 pr-9 text-left text-base text-ink shadow-sm';

  return (
    <div ref={wrapper} className={`relative min-w-0 ${className}`}>
      {!inline && (
        <span id={labelId} className="block text-sm font-medium text-ink">
          {label}
        </span>
      )}
      <button
        ref={trigger}
        type="button"
        id={baseId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${valueId}`}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onTriggerKeyDown}
        className={`${triggerClass} focus-visible:outline-2 focus-visible:outline-brand`}
      >
        {inline && (
          <>
            <span id={labelId} className="text-muted">
              {label}
            </span>
            {/* a real space, so the visible text reads "Device Greenhouse A" and matches the spoken name */}
            {' '}
          </>
        )}
        <span id={valueId} className={`min-w-0 flex-1 truncate ${inline ? 'font-semibold text-ink' : ''}`}>
          {selected ? selected.label : ''}
        </span>
        <Icon
          name="chevron"
          className={`pointer-events-none absolute right-3 h-4 w-4 text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-labelledby={labelId}
          onKeyDown={onListKeyDown}
          className="absolute left-0 top-full z-30 mt-1 max-h-64 w-full min-w-48 overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-card"
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;
            return (
              <li
                key={option.value}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                onClick={() => choose(index)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-brand ${
                  isSelected ? 'bg-brand-soft font-semibold text-brand-ink' : 'text-ink hover:bg-canvas focus:bg-canvas'
                }`}
              >
                <span className="min-w-0 flex-1 break-words">{option.label}</span>
                {isSelected && <Icon name="check" className="h-4 w-4 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
