import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import ColumnTypeBadge from "../datasets/ColumnTypeBadge";
import { describeCell } from "./explorerQuery";

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

// Side panel with ONE row's original values, every column (hidden table columns included).
// Dialog behaviour: focus moves in, Tab stays inside, Escape closes, focus returns to the
// button that opened it.
export default function RowDetailDrawer({ row, columns, onClose, onPrevious, onNext }) {
  const panel = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => {
    const opener = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, []);

  function onKeyDown(event) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = panel.current?.querySelectorAll(FOCUSABLE);
    if (!items || items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const missing = new Set(row.missing);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/30" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="row-detail-title"
        onKeyDown={onKeyDown}
        className="flex h-full w-full max-w-md flex-col bg-surface shadow-card"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 id="row-detail-title" className="text-base font-semibold text-ink">
              Row {row.rowNumber.toLocaleString("en-US")}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Original values from your file. {missing.size === 0 ? "No missing values." : `${missing.size} missing value${missing.size === 1 ? "" : "s"}.`}
            </p>
          </div>
          <button ref={closeButton} type="button" onClick={onClose} aria-label="Close row details" className="rounded-lg p-1.5 text-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <dl className="flex-1 space-y-4 overflow-y-auto p-5">
          {columns.map((column) => {
            const cell = describeCell(row.values[column.index], missing.has(column.index));
            return (
              <div key={column.index} className={`rounded-lg border p-3 ${cell.kind === "value" ? "border-line" : "border-warning/40 bg-warning/10"}`}>
                <dt className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted">
                  <span className="wrap-anywhere text-sm font-semibold text-ink">{column.name}</span>
                  <ColumnTypeBadge type={column.type} />
                  {cell.kind !== "value" && <span className="rounded-full bg-warning/30 px-2 py-0.5 text-xs font-semibold text-ink">Missing</span>}
                </dt>
                <dd className="mt-1.5 whitespace-pre-wrap text-sm text-ink wrap-anywhere">
                  {cell.kind === "blank" ? <span className="text-muted">(empty cell)</span> : cell.full}
                </dd>
              </div>
            );
          })}
        </dl>

        <footer className="flex items-center justify-between border-t border-line p-4">
          <button type="button" onClick={onPrevious} disabled={!onPrevious} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-app-bg disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <ChevronLeft size={16} aria-hidden="true" /> Previous row
          </button>
          <button type="button" onClick={onNext} disabled={!onNext} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-app-bg disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            Next row <ChevronRight size={16} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </div>
  );
}
