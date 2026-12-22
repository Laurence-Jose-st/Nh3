import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { HISTORY_PAGE_SIZE, buildHistoryQuery } from '../lib/history';

// Loads one page of readings. Changing the device, filters or page starts a fresh load.
export function useHistory(deviceCode, filters, page) {
  const query = buildHistoryQuery(filters, { page, pageSize: HISTORY_PAGE_SIZE });
  const key = `${deviceCode}|${query}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    let active = true;
    api(`/api/devices/${encodeURIComponent(deviceCode)}/history?${query}`)
      .then((data) => {
        if (active) setState({ key, data, error: '' });
      })
      .catch((err) => {
        if (active) setState({ key, data: null, error: err.message });
      });
    return () => {
      active = false;
    };
  }, [key, deviceCode, query]);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : '', loading: !current };
}
