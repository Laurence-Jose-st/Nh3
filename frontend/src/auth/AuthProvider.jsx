import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './AuthContext';
import { api, refreshSession, setAccessToken, onSessionExpired } from '../lib/api';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' while we check for a session, then 'ready'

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

  const login = useCallback(async (username, password) => {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      auth: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const signup = useCallback(
    async (username, password) => {
      await api('/api/auth/signup', {
        method: 'POST',
        body: { username, password },
        auth: false,
      });
      return login(username, password);
    },
    [login]
  );

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', {
        method: 'POST',
        auth: false,
        headers: { 'X-Requested-With': 'fetch' },
      });
    } catch {
      // even if the request fails, clear the session on this device
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  // Used after the password changes, because the backend ends every session
  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, status, login, signup, logout, clearSession }),
    [user, status, login, signup, logout, clearSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
