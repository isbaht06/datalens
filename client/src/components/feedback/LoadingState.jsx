import { Loader2 } from "lucide-react";

// Reusable loading indicator (spinner + message) for any screen.
export default function LoadingState({ message = "Loading…" }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center gap-3 py-10 text-muted"
    >
      <Loader2
        className="h-8 w-8 animate-spin text-primary"
        aria-hidden="true"
      />
      <p className="text-sm">{message}</p>
    </div>
  );
}
