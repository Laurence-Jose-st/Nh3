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

// "la••••••07@gmail.com": hides most of the name part so a screenshot or a shared screen does not give the
// address away. The number of dots is fixed, so it does not show how long the name is.
export function maskEmail(value) {
  const email = String(value || '');
  const at = email.lastIndexOf('@');
  if (at < 1) return email;
  const name = email.slice(0, at);
  const domain = email.slice(at);
  const dots = '••••••';
  if (name.length <= 2) return `${name[0]}${dots}${domain}`;
  if (name.length <= 5) return `${name.slice(0, 1)}${dots}${name.slice(-1)}${domain}`;
  return `${name.slice(0, 2)}${dots}${name.slice(-2)}${domain}`;
}
