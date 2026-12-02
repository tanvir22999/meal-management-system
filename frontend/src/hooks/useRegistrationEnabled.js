import { useEffect, useState } from 'react';
import api from '../api/client.js';

/** Whether the server offers public self-registration (off in production). Defaults to "on" until known. */
export function useRegistrationEnabled() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    let cancelled = false;
    api
      .get('/auth/config')
      .then((r) => !cancelled && setEnabled(Boolean(r.data.registrationEnabled)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return enabled;
}
