// API helper. The access token lives only in this module's memory (never localStorage).
// The refresh token is an HttpOnly cookie that the browser sends automatically.
// The built website asks its own address (/api/...), and Vercel passes that on to the backend (see vercel.json).
// That keeps the cookie on one site. With npm run dev, the backend on this computer answers.
const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3000' : '');

let accessToken = null;
let refreshPromise = null; // shared so only one refresh runs at a time
const expiredListeners = new Set();

export class ApiError extends Error {
  // code = a short name for some errors (for example 'password_required'), so a page can react to it
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const OFFLINE_MESSAGE = 'Cannot reach the server. Check your connection and try again.';

// fetch() throws a bare TypeError ("Failed to fetch") when the server cannot be reached.
// This turns it into an ApiError with status 0, so every page shows a readable message.
async function request(url, options) {
  try {
    return await fetch(url, options);
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, 0);
  }
}

export function setAccessToken(token) {
  accessToken = token;
}

// Called when a session cannot be renewed, so the app can send the user to the login page.
export function onSessionExpired(callback) {
  expiredListeners.add(callback);
  return () => expiredListeners.delete(callback);
}

async function readJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Whether the backend answers. Needs no session and changes nothing, so it can be asked again and again, and stopped
// halfway. An error page from the host, or a page instead of data, is not an answer.
export async function serverAnswers(signal) {
  try {
    const res = await fetch(`${API_URL}/api/auth/me`, { credentials: 'omit', cache: 'no-store', signal });
    return res.status < 500 && Boolean(await readJson(res));
  } catch {
    return false;
  }
}

// Asks the backend for a new access token using the refresh cookie.
// If several calls happen at once they all share one request, because the backend
// rotates the refresh token and a second parallel call would log the user out.
export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const res = await request(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'fetch' },
      });
      const data = await readJson(res);
      if (!res.ok) {
        if (res.status === 401) accessToken = null;
        throw new ApiError((data && data.error) || 'Something went wrong. Please try again.', res.status);
      }
      // A page of the host instead of the backend's answer, for example while the server wakes up
      if (!data || !data.accessToken) throw new ApiError(OFFLINE_MESSAGE, 0);
      accessToken = data.accessToken;
      return data;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// A 401 about a wrong current password: the session is fine, so renewing it and asking again would not help.
// Reads a copy, because the reply itself is read later.
async function isWrongPassword(res) {
  const data = await readJson(res.clone());
  return Boolean(data) && data.code === 'wrong_password';
}

// Sends the request; if the token is missing or expired, renews it once and retries.
async function sendWithRetry(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  const send = () =>
    request(`${API_URL}${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  let res = await send();
  if (res.status === 401 && auth && !(await isWrongPassword(res))) {
    try {
      await refreshSession();
    } catch (err) {
      // Only 401 means that the session has ended. A server that cannot be reached (0), is restarting or is busy
      // may answer the next request, so the user stays signed in.
      if (err.status !== 401) throw err;
      expiredListeners.forEach((callback) => callback());
      throw new ApiError('Your session expired. Please log in again.', 401);
    }
    res = await send();
  }
  return res;
}

// Use auth: false for calls that do not need a token (login, signup, logout).
export async function api(path, options = {}) {
  const res = await sendWithRetry(path, options);
  const data = await readJson(res);
  if (!res.ok) {
    throw new ApiError((data && data.error) || 'Something went wrong', res.status, data && data.code);
  }
  return data;
}

// Downloads a file (for example a CSV) with the login token. A plain link cannot send the
// token, because it is kept only in memory. Returns a Blob.
export async function apiDownload(path) {
  const res = await sendWithRetry(path);
  if (!res.ok) {
    const data = await readJson(res);
    throw new ApiError((data && data.error) || 'The download failed', res.status);
  }
  return res.blob();
}
