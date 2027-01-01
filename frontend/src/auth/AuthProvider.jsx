import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './AuthContext';
import { api, refreshSession, setAccessToken, onSessionExpired } from '../lib/api';
import { setTimeZone } from '../lib/timeZones';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' while we check for a session, then 'ready'

  // Set before the pages below are drawn, because every time on them uses it
  setTimeZone(user ? user.timeZone : null);

  // On page load, try to restore the session from the refresh cookie
  useEffect(() => {
    let active = true;
    refreshSession()
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setStatus('ready');
      });
    const stopListening = onSessionExpired(() => setUser(null));
    return () => {
      active = false;
      stopListening();
    };
  }, []);

  // remember = "Stay signed in on this device" was ticked (the session then lasts 30 days)
  const login = useCallback(async (email, password, remember = false) => {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: { email, password, remember: remember === true },
      auth: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  // Creates the account and sends the verification email. The person is NOT signed in yet:
  // they sign in after opening the link (or straight away, with limits until the email is verified).
  const signup = useCallback(async (email, password) => {
    return api('/api/auth/signup', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
  }, []);

  // Asks the backend who the signed-in user is now (for example after the email was verified in another tab)
  const reloadUser = useCallback(async () => {
    try {
      const data = await api('/api/auth/me');
      setUser(data.user);
    } catch {
      // keep what we have; a failed check must not sign anyone out
    }
  }, []);

  // Saves the profile (display name, time zone, picture) or skips the one-time step with { skip: true }
  const updateProfile = useCallback(async (fields) => {
    const data = await api('/api/auth/profile', { method: 'POST', body: fields });
    setUser(data.user);
    return data.user;
  }, []);

  // Hides (true) or shows again (false) the Getting started checklist on the Dashboard
  const setOnboardingHidden = useCallback(async (hidden) => {
    const data = await api('/api/auth/onboarding', { method: 'POST', body: { hidden } });
    setUser(data.user);
    return data.user;
  }, []);

  // Throws when the backend did not answer. Only the backend can remove the sign-in cookie, so the person is then
  // still signed in, and the page must not look signed out.
  const logout = useCallback(async () => {
    await api('/api/auth/logout', {
      method: 'POST',
      auth: false,
      headers: { 'X-Requested-With': 'fetch' },
    });
    setAccessToken(null);
    setUser(null);
  }, []);

  // Forgets the session on this device without calling the backend
  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  // Used after the password changes: the backend ends the other sessions and gives this device a new one
  const applySession = useCallback((data) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  }, []);

  const value = useMemo(
    () => ({ user, status, login, signup, logout, clearSession, applySession, reloadUser, updateProfile, setOnboardingHidden }),
    [user, status, login, signup, logout, clearSession, applySession, reloadUser, updateProfile, setOnboardingHidden]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
