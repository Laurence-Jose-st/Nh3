import { APP_NAME } from '../config';

// Logo tile (teal square with a white pulse line) and the app name
export default function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-brand" aria-hidden="true">
        <svg viewBox="0 0 32 32" className="h-8 w-8" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 16H12L15.3 10.5L17.5 21.5L20 16H24" />
        </svg>
      </span>
      <span className="text-[17px] font-bold tracking-tight text-ink">{APP_NAME}</span>
    </div>
  );
}
