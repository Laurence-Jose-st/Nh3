import { AVATAR_KEYS } from './avatarShapes';

export { AVATAR_KEYS };

// Falls back to the first picture for a missing or unknown key
export function avatarFor(key) {
  return AVATAR_KEYS.includes(key) ? key : AVATAR_KEYS[0];
}

// A short name for screen readers: "Picture 3"
export function avatarName(key) {
  return `Picture ${AVATAR_KEYS.indexOf(avatarFor(key)) + 1}`;
}
