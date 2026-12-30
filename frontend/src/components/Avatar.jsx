import { AVATAR_SHAPES } from '../lib/avatarShapes';
import { avatarFor } from '../lib/avatars';

// A round profile picture. avatar = a key a1 to a12; an unknown or missing key shows a1 so the page never breaks.
// size is a Tailwind size class pair such as "h-9 w-9". The picture is decoration (the name is next to it),
// unless a label is given.
export default function Avatar({ avatar, size = 'h-9 w-9', label, className = '' }) {
  const key = avatarFor(avatar);
  const clip = `avatar-clip-${key}`;
  return (
    <svg
      viewBox="0 0 100 100"
      className={`${size} shrink-0 rounded-full ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      focusable="false"
    >
      <defs>
        <clipPath id={clip}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      {/* Trusted markup written in this project (lib/avatarShapes.js), never user input */}
      <g dangerouslySetInnerHTML={{ __html: AVATAR_SHAPES[key] }} />
    </svg>
  );
}
