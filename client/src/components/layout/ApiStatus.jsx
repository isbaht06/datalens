import { useEffect } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getHealth } from "../../services/api";
import { classNames } from "../../utils/classNames";

const CHECK_INTERVAL_MS = 30000; // re-check the backend every 30 seconds

const VIEWS = {
  online: { label: "API connected", dot: "bg-success" },
  offline: { label: "API unreachable", dot: "bg-danger" },
  checking: { label: "Checking API…", dot: "bg-warning" },
};

// Live backend indicator shown in the sidebar footer. It calls the real
// GET /api/health endpoint, so it reflects the actual server state.
export default function ApiStatus() {
  const { status, data, error, reload } = useAsyncData(getHealth);

  useEffect(() => {
    const timer = setInterval(reload, CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [reload]);

  // While re-checking, keep showing the last known good state to avoid flicker.
  const state =
    status === "error"
      ? "offline"
      : status === "success" || data
        ? "online"
        : "checking";
  const view = VIEWS[state];

  return (
    <div
      className="border-t border-line px-5 py-4"
      title={state === "offline" ? error?.message : undefined}
    >
      <p
        role="status"
        aria-live="polite"
        className="flex items-center gap-2 text-xs text-muted"
      >
        <span
          className={classNames("h-2 w-2 rounded-full", view.dot)}
          aria-hidden="true"
        />
        {view.label}
      </p>
      {state === "offline" && (
        <button
          type="button"
          onClick={reload}
          className="mt-2 text-xs font-medium text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Check again
        </button>
      )}
    </div>
  );
}
