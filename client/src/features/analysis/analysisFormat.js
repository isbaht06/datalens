// Display helpers for the analysis screen. Plain functions, tested with node --test.
// The server sends full-precision numbers; rounding happens only here, for display.

const EMPTY = "—"; // shown for a value that does not exist (for example SD of one value)

const wholeFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const smallFormat = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });

/** 1234.5678 -> "1,234.57"; 0.00412 -> "0.00412"; null or non-finite -> "—". */
export function formatNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return EMPTY;
  if (value !== 0 && Math.abs(value) < 1) return smallFormat.format(value);
  return wholeFormat.format(value);
}

/** 33.333 -> "33.3%"; null -> "—". */
export function formatPercent(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return EMPTY;
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value)}%`;
}

/** 98 -> "98 days"; 1 -> "1 day"; 0.5 -> "0.5 days"; null -> "—". */
export function formatDays(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return EMPTY;
  const text = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
  return `${text} ${value === 1 ? "day" : "days"}`;
}

/** The statistics columns of one kind, in file order: groupColumns(columns, "numeric"). */
export function groupColumns(columns, kind) {
  return columns.filter((column) => column.details?.kind === kind);
}

/** Total missing cells and the share of all cells, for the summary cards. */
export function missingTotals(columns, rowCount) {
  const missing = columns.reduce((total, column) => total + column.missingCount, 0);
  const cells = columns.length * rowCount;
  return { missing, cells, percent: cells === 0 ? 0 : (missing / cells) * 100 };
}
