import { useCallback, useEffect, useState } from "react";

/**
 * Runs an async function and tracks its status: 'loading' | 'success' | 'error'.
 * Every screen uses this so loading, error and retry behave the same everywhere.
 * `asyncFn` must be a stable reference (a module-level function from services/api.js).
 */
export function useAsyncData(asyncFn) {
  const [state, setState] = useState({
    status: "loading",
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false; // ignore results that arrive after unmount or a newer retry
    asyncFn()
      .then((data) => {
        if (!ignore) setState({ status: "success", data, error: null });
      })
      .catch((error) => {
        if (!ignore) setState({ status: "error", data: null, error });
      });
    return () => {
      ignore = true;
    };
  }, [asyncFn, attempt]);

  const reload = useCallback(() => {
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    setAttempt((count) => count + 1);
  }, []);

  return { ...state, reload };
}
