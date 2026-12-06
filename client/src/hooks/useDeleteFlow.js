import { useCallback, useRef, useState } from "react";
import { isAlreadyDeleted } from "../utils/deleteRules";

/**
 * The state of one "ask, confirm, delete" flow: nothing -> asking (target set) -> deleting (busy)
 * -> done (onDeleted runs) or failed (error shown, dialog stays open for a retry).
 * `deleteFn(target)` calls the API. A second confirm while a delete runs is ignored, and an
 * "already deleted" answer counts as success (see utils/deleteRules.js).
 */
export function useDeleteFlow(deleteFn, onDeleted) {
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const running = useRef(false);

  const ask = useCallback((item) => {
    if (running.current) return;
    setError(null);
    setTarget(item);
  }, []);

  const cancel = useCallback(() => {
    if (running.current) return; // the delete is already on its way
    setTarget(null);
    setError(null);
  }, []);

  const confirm = useCallback(async () => {
    if (running.current || target === null) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await deleteFn(target);
    } catch (failure) {
      if (!isAlreadyDeleted(failure)) {
        setError(failure);
        setBusy(false);
        running.current = false;
        return;
      }
    }
    running.current = false;
    setBusy(false);
    setTarget(null);
    onDeleted?.(target);
  }, [target, deleteFn, onDeleted]);

  return { target, busy, error, ask, cancel, confirm };
}
