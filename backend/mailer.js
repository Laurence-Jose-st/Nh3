// Sends the emails (verify your address, reset your password).
//
// Two modes, picked by MAIL_MODE or, when that is empty, by which settings exist:
//   gmail   sends through the Gmail API over HTTPS. This works on hosts that block SMTP (Render free plan).
//   console prints the email to the terminal. For local development only, because the links in it are secrets.
//
// The Gmail settings live only in the backend environment (backend/.env, Render). Never in the website.
//   GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER
const APP_NAME = 'amoNHa';

const isProd = process.env.NODE_ENV === 'production';

function gmailConfigured() {
  return ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER'].every(
    (name) => (process.env[name] || '').trim() !== ''
  );
}

function mode() {
  const chosen = (process.env.MAIL_MODE || '').trim().toLowerCase();
  if (chosen === 'gmail' || chosen === 'console') return chosen;
  return gmailConfigured() ? 'gmail' : 'console';
}

// ---------- Gmail API ----------
let cachedToken = null; // { value, expiresAt }

async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60 * 1000) return cachedToken.value;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID,
      client_secret: process.env.GMAIL_CLIENT_SECRET,
      refresh_token: process.env.GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    // Google's error code (for example invalid_grant when the refresh token expired). Never the secrets.
    throw new Error(`Gmail sign in failed: ${data.error || res.status}`);
  }
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return cachedToken.value;
}

// Header values must not contain line breaks, or a crafted value could add extra headers.
function headerSafe(value) {
  return String(value).replace(/[\r\n]+/g, ' ').trim();
}

// Non-ASCII subjects are sent as an encoded word so every mail app shows them right.
function encodeSubject(subject) {
  const clean = headerSafe(subject);
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function buildMessage({ to, subject, text, html }) {
  const boundary = `amonha_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const sender = headerSafe(process.env.GMAIL_SENDER);
  const lines = [
    `From: ${encodeSubject(APP_NAME)} <${sender}>`,
    `To: ${headerSafe(to)}`,
    `Subject: ${encodeSubject(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}

async function sendWithGmail(message) {
  const token = await getAccessToken();
  const raw = Buffer.from(buildMessage(message), 'utf8').toString('base64url');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(`Gmail send failed: ${(data.error && (data.error.status || data.error.message)) || res.status}`);
  }
}

// ---------- Public function ----------
// message: { to, subject, text, html }. Throws when the email could not be sent.
async function sendMail(message) {
  if (mode() === 'gmail') {
    if (!gmailConfigured()) throw new Error('Gmail is not configured (check GMAIL_* settings)');
    return sendWithGmail(message);
  }
  if (isProd) {
    // The text holds a secret link, so it is never printed on a real server.
    throw new Error('Email is not configured: set the GMAIL_* settings (or MAIL_MODE=gmail)');
  }
  console.log(`\n--- EMAIL (console mode) ---\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n--- END EMAIL ---\n`);
}

// ---------- Email templates ----------
const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout({ heading, intro, buttonLabel, link, outro }) {
  const safeLink = escapeHtml(link);
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f8fe;font-family:Inter,Arial,sans-serif;color:#0f2a52">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #dce7f5;border-radius:16px;padding:28px">
<p style="margin:0 0 16px;font-size:20px;font-weight:700;color:#1558ba">${APP_NAME}</p>
<h1 style="margin:0 0 12px;font-size:20px">${escapeHtml(heading)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:22px;color:#4f6283">${escapeHtml(intro)}</p>
<p style="margin:0 0 20px"><a href="${safeLink}" style="display:inline-block;background:#1e6fe0;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:12px">${escapeHtml(buttonLabel)}</a></p>
<p style="margin:0 0 8px;font-size:13px;line-height:20px;color:#4f6283">Or copy this link into your browser:<br><span style="word-break:break-all">${safeLink}</span></p>
<p style="margin:16px 0 0;font-size:13px;line-height:20px;color:#4f6283">${escapeHtml(outro)}</p>
</div></body></html>`;
  const text = `${heading}\n\n${intro}\n\n${buttonLabel}: ${link}\n\n${outro}\n`;
  return { html, text };
}

function verifyEmail(to, link) {
  return {
    to,
    subject: `Verify your email for ${APP_NAME}`,
    ...layout({
      heading: 'Verify your email',
      intro: `Welcome to ${APP_NAME}. Confirm that this is your email address to finish setting up your account. The link works for 24 hours, and the page may ask for the password you chose.`,
      buttonLabel: 'Verify email',
      link,
      outro: `If you did not create an account, you can ignore this email. ${APP_NAME} will never ask for your password by email.`,
    }),
  };
}

function resetEmail(to, link) {
  return {
    to,
    subject: `Reset your ${APP_NAME} password`,
    ...layout({
      heading: 'Reset your password',
      intro: 'We received a request to reset your password. The link works for 1 hour and can be used once.',
      buttonLabel: 'Choose a new password',
      link,
      outro: `If you did not ask for this, you can ignore this email and your password stays the same. ${APP_NAME} will never ask for your password by email.`,
    }),
  };
}

// Sent instead of a verification link when someone signs up with an address that already has an account,
// so the sign up page cannot be used to find out who has an account.
function alreadyRegisteredEmail(to, signInLink) {
  return {
    to,
    subject: `You already have an ${APP_NAME} account`,
    ...layout({
      heading: 'You already have an account',
      intro: `Someone tried to create an ${APP_NAME} account with this email address, but it is already registered. If it was you, sign in instead. If you forgot your password, use "Forgot password" on the sign in page.`,
      buttonLabel: 'Go to sign in',
      link: signInLink,
      outro: 'If it was not you, you can ignore this email. Nothing was changed.',
    }),
  };
}

module.exports = { sendMail, verifyEmail, resetEmail, alreadyRegisteredEmail, buildMessage, mode };
