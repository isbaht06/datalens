import { smallLinkButton } from "./styles";
import { describeRange, hasNext, hasPrevious } from "./pagination";

const buttonClass = `${smallLinkButton} disabled:cursor-not-allowed disabled:opacity-50`;

// Previous/Next controls, a range description and an optional page-size selector.
// `disabled` is used while a new page is loading.
export default function PaginationBar({
  page,
  totalPages,
  limit,
  totalItems,
  noun = "rows",
  pageSizes,
  onPageChange,
  onLimitChange,
  disabled = false,
}) {
  return (
    <nav
      aria-label={`${noun} pages`}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <p className="text-muted" aria-live="polite">
        {describeRange({ page, limit, totalItems, noun })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {onLimitChange && (
          <label className="flex items-center gap-2 text-muted">
            Rows per page
            <select
              value={limit}
              disabled={disabled}
              onChange={(event) => onLimitChange(Number(event.target.value))}
              className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {pageSizes.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className={buttonClass}
          disabled={disabled || !hasPrevious(page)}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="text-ink">
          Page {page} of {Math.max(totalPages, 1)}
        </span>
        <button
          type="button"
          className={buttonClass}
          disabled={disabled || !hasNext(page, totalPages)}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
