import { useCallback } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getActivity } from "../../services/api";

/** The newest dashboard events: { events, limit }. Call `reload()` after something changed. */
export function useActivity(limit = 10) {
  const load = useCallback(() => getActivity({ limit }), [limit]);
  return useAsyncData(load);
}
