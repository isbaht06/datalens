import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { MAX_SEARCH_LENGTH } from "./explorerQuery";

const DELAY_MS = 300;

// Search input. The text is sent to the server after a short pause (or on Enter), so typing
// does not start one request per key. The parent remounts it (key) to clear it.
export default function SearchBox({ committed, onCommit, columns, searchColumn, onSearchColumn }) {
  const [text, setText] = useState(committed);

  useEffect(() => {
    if (text.trim() === committed.trim()) return undefined;
    const timer = setTimeout(() => onCommit(text), DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, committed, onCommit]);

  return (
    // Narrow screens: the group takes the full row (search, then the column selector, each on its
  // own line) so the Add filter and Columns buttons wrap below instead of overlapping.
  // From the sm breakpoint it is the same single row as before.
  <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1">
      <div className="relative min-w-0 flex-1 basis-full sm:min-w-52 sm:basis-0">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          type="search"
          value={text}
          maxLength={MAX_SEARCH_LENGTH}
          aria-label="Search all rows"
          placeholder="Search every row of the dataset…"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") onCommit(text);
          }}
          className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-9 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        {text !== "" && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              onCommit("");
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <label className="flex w-full items-center gap-2 text-sm text-muted sm:w-auto">
        <span className="sr-only sm:not-sr-only">In</span>
        <select
          value={searchColumn ?? ""}
          onChange={(event) => onSearchColumn(event.target.value === "" ? null : Number(event.target.value))}
          aria-label="Search in column"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:max-w-44 sm:flex-none"
        >
          <option value="">All columns</option>
          {columns.map((column) => (
            <option key={column.index} value={column.index}>
              {column.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
