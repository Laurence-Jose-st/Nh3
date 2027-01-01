// The one rule for "how old is too old", used for the online status, the sensor cards and the alerts.
// A device counts as online if its last reading arrived within this many seconds (change it in backend/.env).
const ONLINE_WINDOW_SECONDS = Number(process.env.ONLINE_WINDOW_SECONDS) || 120;

// Whether a value was measured longer ago than that. It is then not a current value.
function isOld(recordedAt, now = Date.now()) {
  return now - new Date(recordedAt).getTime() > ONLINE_WINDOW_SECONDS * 1000;
}

// ---------- Devices that only send late readings ----------
// A device that was offline sends late readings for a moment, which is fine. When nothing else comes for longer than
// the window, its clock is probably slow. Its readings then raise no alerts, so this must not go unnoticed.
const WARN_AGAIN_MS = 60 * 60 * 1000;
const lateSince = new Map(); // deviceCode -> { since, warnedAt }

// Called for every reading. Returns whether it is late.
function checkLate(deviceCode, recordedAt, arrivedAt) {
  const now = arrivedAt.getTime();
  if (!isOld(recordedAt, now)) {
    lateSince.delete(deviceCode);
    return false;
  }
  const entry = lateSince.get(deviceCode) || { since: now, warnedAt: null };
  lateSince.set(deviceCode, entry);
  const due = entry.warnedAt === null ? isOld(entry.since, now) : now - entry.warnedAt >= WARN_AGAIN_MS;
  if (due) {
    entry.warnedAt = now;
    const minutes = Math.round((now - recordedAt.getTime()) / 60000);
    console.warn(
      `${deviceCode} sends only late readings (the last one is ${minutes} minutes old). They are saved, but raise no alerts. Check the clock of the device.`
    );
  }
  return true;
}

module.exports = { ONLINE_WINDOW_SECONDS, isOld, checkLate };
