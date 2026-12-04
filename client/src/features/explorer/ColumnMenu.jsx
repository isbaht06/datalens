import { useEffect, useRef, useState } from "react";
import { Columns3 } from "lucide-react";
import { smallLinkButton } from "../datasets/styles";

// "Columns" button with a list of checkboxes that hides or shows table columns. Hiding only
// changes what the table draws: hidden columns are still searched, filtered and in row details.
export default function ColumnMenu({ columns, hidden, onToggle, onShowAll }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const visibleCount = columns.length - hidden.size;

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (box.current && !box.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} className={`${smallLinkButton} inline-flex items-center gap-2 py-2`}>
        <Columns3 size={16} aria-hidden="true" />
        Columns ({visibleCount}/{columns.length})
      </button>
      {open && (
        <div role="group" aria-label="Visible columns" className="absolute right-0 z-20 mt-2 max-h-72 w-60 overflow-y-auto rounded-xl border border-line bg-surface p-3 shadow-card">
          <ul className="space-y-1">
            {columns.map((column) => {
              const checked = !hidden.has(column.index);
              return (
                <li key={column.index}>
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={checked}
                      // The last visible column cannot be hidden, so the table is never empty.
                      disabled={checked && visibleCount === 1}
                      onChange={() => onToggle(column.index)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="truncate" title={column.name}>{column.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={onShowAll} disabled={hidden.size === 0} className="mt-3 text-sm font-semibold text-primary disabled:text-muted">
            Show all columns
          </button>
        </div>
      )}
    </div>
  );
}
