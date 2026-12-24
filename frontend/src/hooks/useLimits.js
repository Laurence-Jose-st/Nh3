import { useEffect, useState } from 'react';
import { api } from '../lib/api';

// The safe range of each sensor on one device. Pass an interval to keep it fresh (the Dashboard
// does, so limits changed on the Settings page show up without a reload).
export function useLimits(deviceCode, intervalMs = 0) {
  const [state, setState] = useState({ key: '', limits: {}, error: '' });

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api(`/api/devices/${encodeURIComponent(deviceCode)}/limits`);
        if (active) setState({ key: deviceCode, limits: data.limits, error: '' });
      } catch (err) {
        // without limits the page still works, it just shows no colors
        if (active) setState((current) => ({ ...current, key: deviceCode, error: err.message }));
      }
    }
    load();
    const timer = intervalMs ? setInterval(load, intervalMs) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [deviceCode, intervalMs]);

  const current = state.key === deviceCode;
  return { limits: current ? state.limits : {}, loaded: current, error: current ? state.error : '' };
}
