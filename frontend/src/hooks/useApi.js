import { useCallback, useEffect, useRef, useState } from 'react';
import { parseError } from '../api/client.js';

/**
 * Fetch data with loading / error state. Re-fetches when `deps` change and
 * (silently) when the tab regains focus, so one user's changes show up on
 * another user's screen without a manual refresh.
 */
export function useApi(fetcher, deps = [], { enabled = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const seq = useRef(0);

  const run = useCallback(async (silent = false) => {
    const id = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const result = await fetcherRef.current();
      if (id === seq.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (id === seq.current && !silent) setError(parseError(e).message);
    } finally {
      if (id === seq.current && !silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    setData(null);
    run(false);
    return () => {
      seq.current += 1; // ignore stale responses
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    const onFocus = () => document.visibilityState === 'visible' && run(true);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, run]);

  return { data, setData, loading, error, reload: () => run(true), refetch: () => run(false) };
}
