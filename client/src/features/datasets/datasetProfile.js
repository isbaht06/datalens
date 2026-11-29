// Small display helpers for dataset screens. Plain functions, tested with node --test.

const REASON_TEXT = { blank: "blank header", duplicate: "duplicate header" };

/** True for an empty cell: null, undefined or blank text. (The raw value is never changed.) */
export function isMissingCell(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

/**
 * True when EVERY filled column name is a whole number of up to 4 digits (2023, 2024, 12).
 * The server accepts such a first row as headers (decision D20); this lets the preview warn
 * that a file without a header row would have been read the same way.
 */
export function looksLikeNumericHeaders(columns) {
  const names = columns
    .map((column) => String(column.originalName ?? "").trim())
    .filter((name) => name !== "");
  return names.length > 0 && names.every((name) => /^\d{1,4}$/.test(name));
}

/** Explains a renamed column ("Renamed (blank header); original: (blank)"), or '' if not renamed. */
export function columnNote(column) {
  if (!column.renamed) return "";
  const original =
    column.originalName === "" ||
    column.originalName === null ||
    column.originalName === undefined
      ? "(blank)"
      : `"${column.originalName}"`;
  return `Renamed (${REASON_TEXT[column.reason] ?? column.reason}); original: ${original}`;
}

/** "15 Jun 2026, 12:00" from an ISO date, or "Unknown" when it is missing or invalid. */
export function formatUploadDate(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** True when the API says the dataset does not exist (deleted, or a malformed id). */
export function isDatasetGoneError(error) {
  return ["DATASET_NOT_FOUND", "INVALID_DATASET_ID"].includes(error?.code);
}

/**
 * Human-readable name of a dataset for page headers: the original file name, plus the selected
 * worksheet when there is one ("months.xlsx · Worksheet: Feb"). CSV files show only the name.
 * The dataset id is never shown to users.
 */
export function datasetLabel(dataset) {
  const name = String(dataset?.originalName ?? "").trim() || "Untitled dataset";
  const sheet = String(dataset?.sheetName ?? "").trim();
  return sheet ? `${name} · Worksheet: ${sheet}` : name;
}
