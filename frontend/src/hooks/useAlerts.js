import { useEffect, useState } from 'react';
import { api } from '../lib/api';

// Open alerts first, then recent resolved ones. Refreshes every 10 seconds.
export function useAlerts(deviceCode, intervalMs = 10000) {
  const [state, setState] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api(`/api/devices/${encodeURIComponent(deviceCode)}/alerts?limit=10`);
        if (active) setState({ key: deviceCode, data, error: '' });
      } catch (err) {
        if (active) {
          setState((current) => ({ key: deviceCode, data: current.key === deviceCode ? current.data : null, error: err.message }));
        }
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, intervalMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [deviceCode, intervalMs]);

  const current = state.key === deviceCode;
  return { data: current ? state.data : null, error: current ? state.error : '' };
}
