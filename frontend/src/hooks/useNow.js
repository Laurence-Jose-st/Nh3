import { useEffect, useState } from 'react';

// Returns the current time and updates it on a timer, so "5 seconds ago" keeps counting.
export function useNow(intervalMs = 10000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
