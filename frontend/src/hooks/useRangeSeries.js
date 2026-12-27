import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { endOfDayISO, startOfDayISO } from '../lib/dates';

// Averaged readings of one sensor between two days ("YYYY-MM-DD", in the user's time zone).
// Loads once per change; the History page is not live.
export function useRangeSeries(deviceCode, sensor, from, to) {
  const key = `${deviceCode}|${sensor}|${from}|${to}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ sensor });
    if (from) params.set('from', startOfDayISO(from));
    else params.set('from', new Date(Date.now() - 7 * 86400000).toISOString());
    if (to) params.set('to', endOfDayISO(to));
    api(`/api/devices/${encodeURIComponent(deviceCode)}/series?${params.toString()}`)
      .then((data) => {
        if (active) setState({ key, data, error: '' });
      })
      .catch((err) => {
        if (active) setState({ key, data: null, error: err.message });
      });
    return () => {
      active = false;
    };
  }, [key, deviceCode, sensor, from, to]);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : '', loading: !current };
}
