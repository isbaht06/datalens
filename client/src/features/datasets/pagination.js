// Pagination helpers for tables. They only describe what the server already paged.

// Row page sizes offered to the user. The server accepts up to 200 rows per page (D38).
export const PAGE_SIZES = Object.freeze([10, 25, 50, 100]);
export const DEFAULT_PAGE_SIZE = 25;

export const hasPrevious = (page) => page > 1;
export const hasNext = (page, totalPages) => page < totalPages;

const formatNumber = (value) => value.toLocaleString("en-US");

/** "Showing 11 to 20 of 25 rows". `noun` names the items ("rows", "datasets"). */
export function describeRange({ page, limit, totalItems, noun = "rows" }) {
  if (totalItems <= 0) return `No ${noun}`;
  const start = (page - 1) * limit + 1;
  if (start > totalItems) {
    return `No ${noun} on this page (${formatNumber(totalItems)} in total)`;
  }
  const end = Math.min(page * limit, totalItems);
  return `Showing ${formatNumber(start)} to ${formatNumber(end)} of ${formatNumber(totalItems)} ${noun}`;
}
