import { useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import Button from "./Button";

// Modal confirmation for destructive actions. It uses the browser's own <dialog> element, which
// already traps focus inside, closes on Escape and returns focus to the button that opened it.
// Rendered only while there is something to confirm; while `busy` it cannot be dismissed.
export default function ConfirmDialog({ title, children, confirmLabel = "Delete", busy = false, error = null, onConfirm, onCancel }) {
  const dialog = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (element?.open) element.close(); // gives focus back to the opener
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault(); // Escape: let the flow decide (ignored while deleting)
        onCancel();
      }}
      onMouseDown={(event) => event.target === event.currentTarget && onCancel()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card border border-line bg-surface p-0 text-ink shadow-card backdrop:bg-ink/30"
    >
      <div className="p-6">
        <h2 id="confirm-title" className="text-base font-semibold">{title}</h2>
        <div className="mt-2 text-sm text-ink">{children}</div>
        {error && <p role="alert" className="wrap-anywhere mt-3 rounded-lg bg-danger/5 p-3 text-sm text-danger">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy} autoFocus>Cancel</Button>
          <Button variant="danger" icon={Trash2} onClick={onConfirm} loading={busy}>{confirmLabel}</Button>
        </div>
      </div>
    </dialog>
  );
}
