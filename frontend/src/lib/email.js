// The email check used on the Sign in, Sign up and Forgot password pages. Same idea as the backend:
// one @, no spaces, a dot in the domain. The real proof that an address works is the verification email.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const EMAIL_HINT = 'Enter a valid email address, for example name@example.com.';

// Returns a short message when the address cannot be right, or '' when it looks fine
export function emailProblem(value) {
  const email = value.trim();
  if (!email) return 'Enter your email address.';
  if (email.length > 254 || !EMAIL_RE.test(email)) return EMAIL_HINT;
  return '';
}
