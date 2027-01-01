// Replies of the pretend backend for someone with one device. Use them as the third argument of openApp().
export const CODE = 'NH3-TEST';

export function withDevice({ online = true, lastSeen = new Date().toISOString(), latest = {}, limits = {}, alerts = [], history = [] } = {}) {
  const device = { deviceCode: CODE, name: 'Test tank', location: null, online, lastSeen, mqttStatus: null };
  const url = `GET /api/devices/${CODE}`;
  return {
    'GET /api/devices': () => [200, [device]],
    [`${url}/latest`]: () => [200, { ...device, latest }],
    [`${url}/limits`]: () => [200, { deviceCode: CODE, limits }],
    [`${url}/alerts`]: () => [200, { openCount: alerts.filter((alert) => !alert.resolvedAt).length, page: 1, pageSize: 10, total: alerts.length, totalPages: 1, alerts }],
    [`${url}/history`]: () => [200, { page: 1, pageSize: 10, total: history.length, totalPages: 1, rows: history }],
    [`${url}/series`]: () => [200, { points: [], starts: [], bucketSeconds: 900, from: lastSeen, to: lastSeen }],
  };
}
