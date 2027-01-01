import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { shownTimeZone } from '../lib/timeZones';

// Loads the averaged readings for one sensor and range, and refreshes them every 30 seconds.
// Changing the device, sensor or range starts a fresh load (the old chart is not shown under new labels).
export function useSeries(deviceCode, sensor, range, intervalMs = 30000) {
  const key = `${deviceCode}|${sensor}|${range}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const query = `sensor=${encodeURIComponent(sensor)}&range=${encodeURIComponent(range)}&timeZone=${encodeURIComponent(shownTimeZone() || '')}`;
        const data = await api(`/api/devices/${encodeURIComponent(deviceCode)}/series?${query}`);
        if (active) setState({ key, data, error: '' });
      } catch (err) {
        // keep the chart that is already on screen for this selection, and show the error beside it
        if (active) {
          setState((current) => ({ key, data: current.key === key ? current.data : null, error: err.message }));
        }
      }
    }

    load();
    const timer = setInterval(() => {
      if (!document.hidden) load(); // no point refreshing a tab nobody is looking at
    }, intervalMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [key, deviceCode, sensor, range, intervalMs]);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : '', loading: !current };
}
