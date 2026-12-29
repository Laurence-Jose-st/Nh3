import { useEffect } from 'react';
import { APP_NAME } from '../config';

// Sets the browser tab title, for example "History · amoNHa", so tabs and history entries are easy to tell apart.
export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
