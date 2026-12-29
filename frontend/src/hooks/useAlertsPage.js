import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export const ALERTS_PAGE_SIZE = 10;

// One page of a device's alerts, optionally only Warning or Critical ones.
// Changing the device, filter or page starts a fresh load; the open alerts refresh every 10 seconds.
export function useAlertsPage(deviceCode, severity, page, intervalMs = 10000) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(ALERTS_PAGE_SIZE) });
  if (severity) params.set('severity', severity);
  const query = params.toString();
  const key = `${deviceCode}|${query}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api(`/api/devices/${encodeURIComponent(deviceCode)}/alerts?${query}`);
        if (active) setState({ key, data, error: '' });
      } catch (err) {
        if (active) setState((current) => ({ key, data: current.key === key ? current.data : null, error: err.message }));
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
  }, [key, deviceCode, query, intervalMs]);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : '' };
}
