import { useState } from "react";
import { MAX_FILTER_TEXT_LENGTH, draftToFilter, emptyDraft, opsForType, validateDraft } from "./explorerQuery";

const field =
  "w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const label = "block text-xs font-medium text-muted";

// Form for ONE filter. The operators and inputs follow the column's detected type; the draft is
// checked before it is applied, and the server checks it again. Applying a filter on a column
// that already has one replaces it.
export default function FilterEditor({ columns, initialColumn, existing, filterValues, onApply, onCancel }) {
  const [draft, setDraft] = useState(() => emptyDraft(columns.find((c) => c.index === initialColumn) ?? columns[0]));
  const [error, setError] = useState(null);

  const column = columns.find((c) => c.index === draft.column) ?? columns[0];
  const type = column.type ?? null;
  const ops = opsForType(type);
  const replaces = existing.some((filter) => filter.column === column.index);
  const set = (patch) => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setError(null);
  };

  function changeColumn(index) {
    setDraft(emptyDraft(columns.find((c) => c.index === index)));
    setError(null);
  }

  function submit(event) {
    event.preventDefault();
    const problem = validateDraft(draft, type);
    if (problem) {
      setError(problem);
      return;
    }
    onApply(draftToFilter(draft, type));
  }

  const options = filterValues?.[column.index] ?? null; // real distinct values, when known

  return (
    <form onSubmit={submit} aria-label="Add a filter" className="rounded-xl border border-line bg-app-bg p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="filter-column" className={label}>Column</label>
          <select id="filter-column" value={column.index} onChange={(e) => changeColumn(Number(e.target.value))} className={field}>
            {columns.map((c) => (
              <option key={c.index} value={c.index}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-op" className={label}>Condition</label>
          <select id="filter-op" value={draft.op} onChange={(e) => set({ op: e.target.value })} className={field}>
            {ops.map((op) => (
              <option key={op.id} value={op.id}>{op.label}</option>
            ))}
          </select>
        </div>

        {draft.op === "between" && type === "numeric" && (
          <>
            <div>
              <label htmlFor="filter-min" className={label}>Minimum</label>
              <input id="filter-min" type="number" step="any" value={draft.min} onChange={(e) => set({ min: e.target.value })} className={field} />
            </div>
            <div>
              <label htmlFor="filter-max" className={label}>Maximum</label>
              <input id="filter-max" type="number" step="any" value={draft.max} onChange={(e) => set({ max: e.target.value })} className={field} />
            </div>
          </>
        )}

        {draft.op === "between" && type === "date" && (
          <>
            <div>
              <label htmlFor="filter-from" className={label}>From</label>
              <input id="filter-from" type="date" value={draft.from} onChange={(e) => set({ from: e.target.value })} className={field} />
            </div>
            <div>
              <label htmlFor="filter-to" className={label}>To (whole day included)</label>
              <input id="filter-to" type="date" value={draft.to} onChange={(e) => set({ to: e.target.value })} className={field} />
            </div>
          </>
        )}

        {draft.op === "equals" && type === "boolean" && (
          <div>
            <label htmlFor="filter-bool" className={label}>Value</label>
            <select id="filter-bool" value={draft.value} onChange={(e) => set({ value: e.target.value })} className={field}>
              <option value="true">true</option>
              <option value="false">false</option>
            </select>
          </div>
        )}

        {draft.op === "equals" && type !== "boolean" && (
          <div>
            <label htmlFor="filter-value" className={label}>Value (exact, case-sensitive)</label>
            {options ? (
              <select id="filter-value" value={draft.value} onChange={(e) => set({ value: e.target.value })} className={field}>
                <option value="">Choose a value…</option>
                {options.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            ) : (
              <input id="filter-value" type="text" maxLength={MAX_FILTER_TEXT_LENGTH} value={draft.value} onChange={(e) => set({ value: e.target.value })} className={field} />
            )}
          </div>
        )}

        {draft.op === "contains" && (
          <div>
            <label htmlFor="filter-contains" className={label}>Text (ignores case)</label>
            <input id="filter-contains" type="text" maxLength={MAX_FILTER_TEXT_LENGTH} value={draft.value} onChange={(e) => set({ value: e.target.value })} className={field} />
          </div>
        )}
      </div>

      {replaces && <p className="mt-2 text-xs text-muted">This replaces the current filter on “{column.name}”.</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">{error}</p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
          Apply filter
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-app-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          Cancel
        </button>
      </div>
    </form>
  );
}
