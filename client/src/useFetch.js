import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

// Loads data from the API and exposes loading/error states plus two ways to load again:
// - reload(): shows the loading state (used after the user does something)
// - refresh(): silent, keeps the current data on screen (used by live updates)
export function useFetch(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async (silent) => {
    // Only the newest request may update the screen, so a slow old response cannot overwrite fresh data.
    const request = ++latest.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const result = await api(path);
      if (request === latest.current) {
        setData(result);
        setError('');
      }
    } catch (err) {
      if (request === latest.current) setError(err.message);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load(false);
  }, [load]);

  const reload = useCallback(() => load(false), [load]);
  const refresh = useCallback(() => load(true), [load]);

  return { data, error, loading, reload, refresh };
}