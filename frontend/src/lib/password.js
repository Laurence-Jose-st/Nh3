// The password rule, the same on the Sign up and Change password pages and in the backend:
// at least 8 characters, with a letter and a number (and at most 72 bytes, a limit of the hashing).
export const PASSWORD_HINT = 'Use at least 8 characters, including a letter and a number.';

// Returns a short message when the password breaks the rule, or '' when it is fine
export function passwordProblem(password) {
  if (password.length < 8 || !/\p{L}/u.test(password) || !/\d/.test(password)) return PASSWORD_HINT;
  if (new TextEncoder().encode(password).length > 72) return 'Use a shorter password (at most 72 bytes).';
  return '';
}
