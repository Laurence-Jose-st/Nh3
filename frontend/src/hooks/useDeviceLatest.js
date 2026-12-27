import { useEffect, useState } from 'react';
import { api } from '../lib/api';

// Loads the newest value of every sensor for one device and refreshes it on a timer.
// Polling pauses while the browser tab is hidden and resumes (with an immediate refresh) when it returns.
export function useDeviceLatest(deviceCode, intervalMs = 5000) {
  const [state, setState] = useState({ data: null, error: '', loading: true, updatedAt: null });

  useEffect(() => {
    let active = true;
    let timer = null;
    let inFlight = false;

    async function load() {
      if (inFlight) return; // never stack requests if the server is slow
      inFlight = true;
      try {
        const data = await api(`/api/devices/${encodeURIComponent(deviceCode)}/latest`);
        if (active) setState({ data, error: '', loading: false, updatedAt: Date.now() });
      } catch (err) {
        // keep the last good data on screen and show the error beside it
        if (active) setState((current) => ({ ...current, error: err.message, loading: false }));
      } finally {
        inFlight = false;
      }
    }

    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    function start() {
      stop();
      load();
      timer = setInterval(load, intervalMs);
    }

    function handleVisibility() {
      if (document.hidden) stop();
      else start();
    }

    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) start();

    return () => {
      active = false;
      stop();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [deviceCode, intervalMs]);

  return state;
}
