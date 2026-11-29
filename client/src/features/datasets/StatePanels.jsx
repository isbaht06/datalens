import { CircleAlert, LoaderCircle } from "lucide-react";

// Loading and error panels for the dataset screens, in the same style as the upload screen.

export function LoadingPanel({ label = "Loading…" }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-10 text-sm text-muted shadow-card"
    >
      <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

// `error` is the { code, message } object produced by services/api.js.
export function ErrorPanel({ title = "Something went wrong", error, onRetry }) {
  return (
    <section
      role="alert"
      className="rounded-2xl border border-danger/30 bg-danger/5 p-6"
    >
      <div className="flex items-start gap-3">
        <CircleAlert
          size={22}
          className="mt-0.5 shrink-0 text-danger"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="text-sm text-ink">
            {error?.message ?? "Please try again."}
          </p>
          {error?.code && (
            <p className="text-xs text-muted">Error code: {error.code}</p>
          )}
        </div>
      </div>
      {onRetry && (
        <div className="mt-5">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Try again
          </button>
        </div>
      )}
    </section>
  );
}
