import { APP_NAME } from '../config';
import { LogoMark, Wordmark } from './Logo';

// The amoNHa logo: the smiling drop, then the name.
// tone="light" (default): the drop sits on a blue tile and the name is blue, for white backgrounds.
// tone="onBlue": the drop and the white name sit straight on a blue bar (sign in header).
export default function BrandMark({ tone = 'light' }) {
  if (tone === 'onBlue') {
    return (
      <div className="flex items-center gap-2.5">
        <LogoMark className="h-[42px] w-auto sm:h-[52px]" />
        <Wordmark label={APP_NAME} className="h-auto w-[62px] text-white sm:w-[76px]" />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand" aria-hidden="true">
        <LogoMark className="h-6 w-auto" />
      </span>
      <Wordmark label={APP_NAME} className="h-[17px] w-auto text-brand-dark" />
    </div>
  );
}
