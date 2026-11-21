import { CloudOff, RefreshCw } from "lucide-react";
import Button from "../ui/Button";

// Reusable error panel with an optional Retry button (matches the HUD error screens).
export default function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 py-10 text-center"
    >
      <div className="rounded-full bg-danger/10 p-4">
        <CloudOff className="h-8 w-8 text-danger" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {message && <p className="max-w-md text-sm text-muted">{message}</p>}
      {onRetry && (
        <Button icon={RefreshCw} onClick={onRetry} className="mt-2">
          Retry
        </Button>
      )}
    </div>
  );
}
