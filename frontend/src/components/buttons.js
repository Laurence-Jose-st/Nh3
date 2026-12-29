// The four button styles of the "UI components" frame. Put one of these (plus a width, for example "w-full")
// on a <button> or a <Link>. A button that is switched off shows the grey look by itself.
const base =
  'inline-flex h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-neutral-bg disabled:text-neutral-text disabled:border-transparent';

// Main action
export const btnPrimary = `${base} bg-brand text-white hover:bg-brand-dark`;
// Second action: white with a thin border
export const btnSecondary = `${base} border border-line bg-white text-ink hover:bg-canvas`;
// Highlighted action, used sparingly
export const btnAccent = `${base} bg-sun text-ink hover:brightness-95`;
// Look of a button that cannot be used (for a <Link> or a <span>; a real <button disabled> gets it automatically)
export const btnDisabled = `${base} cursor-not-allowed bg-neutral-bg text-neutral-text`;
