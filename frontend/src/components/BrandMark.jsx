import { APP_NAME } from '../config';
import { LogoMark, Wordmark } from './Logo';

// The amoNHa logo: the smiling drop on a blue tile, then the name
export default function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand" aria-hidden="true">
        <LogoMark className="h-6 w-auto" />
      </span>
      <Wordmark label={APP_NAME} className="h-[17px] w-auto text-brand-dark" />
    </div>
  );
}
