// Text and number formatting for the PDF report (Day 11). Plain functions, no jsPDF here, so they
// are easy to test. Everything is formatted the same way on every machine: English number style,
// UTC dates, no server time zone or locale.

// jsPDF's built-in fonts only draw Western European (WinAnsi) characters. Any other character
// (for example Urdu or an emoji in a cell value) would come out as garbage, so it is replaced by
// "?" and the report says so in its footnote when that happens (see containsUnsupportedText).
const SUPPORTED = /[\x20-\x7E\xA0-\xFF]/;
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g;

/** True when a text has characters the PDF fonts cannot draw. */
export function containsUnsupportedText(value) {
  const text = String(value ?? "").normalize("NFC").replace(CONTROL, " ");
  return [...text].some((char) => !SUPPORTED.test(char));
}

/**
 * Makes any value safe to draw: text, no control characters, only drawable characters, and
 * shortened with "..." when longer than `max`.
 */
export function pdfText(value, max = Infinity) {
  const text = String(value ?? "")
    .normalize("NFC")
    .replace(CONTROL, " ")
    .replace(/\u2013|\u2014/g, "-") // dashes and typographic quotes become plain ASCII
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...");
  const drawable = [...text].map((char) => (SUPPORTED.test(char) ? char : "?")).join("");
  return drawable.length > max ? `${drawable.slice(0, Math.max(0, max - 3))}...` : drawable;
}

export const DASH = "-"; // shown where there is no value

/**
 * A number for a table cell: thousands separators. Values from 1,000 up keep every whole digit and
 * at most 2 decimals (a total of 1,234,567 must never turn into 1,234,570); smaller values show at
 * most 6 significant digits.
 */
export function formatNumber(value) {
  if (value === null || value === undefined || value === "") return DASH;
  const number = Number(value);
  if (!Number.isFinite(number)) return DASH;
  if (number === 0) return "0";
  const abs = Math.abs(number);
  if (abs >= 1e15 || abs < 1e-6) return number.toExponential(3);
  if (abs >= 1000) return number.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return Number(number.toPrecision(6)).toLocaleString("en-US", { maximumFractionDigits: 10 });
}

export function formatInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number).toLocaleString("en-US") : DASH;
}

/** 12.3456 -> "12.3%" */
export function formatPercent(value, digits = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(digits)}%` : DASH;
}

/** "2026-12-05 13:40 UTC" (always UTC). */
export function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return DASH;
  return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)} UTC`;
}

export function formatBytes(bytes) {
  const number = Number(bytes);
  if (!Number.isFinite(number)) return DASH;
  if (number < 1024) return `${number} B`;
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`;
  return `${(number / (1024 * 1024)).toFixed(2)} MB`;
}

export const TYPE_LABELS = Object.freeze({
  numeric: "Numeric",
  categorical: "Category",
  date: "Date",
  boolean: "True/false",
  identifier: "Identifier",
});

/** The type word for a column; a column whose cells are all missing has no type. */
export const typeLabel = (type) => TYPE_LABELS[type] ?? "Empty";

// Plain-language versions of the skip reasons the analysis stores (codes never reach the reader).
const REASON_TEXT = Object.freeze({
  TOO_FEW_VALUES: "fewer than 4 valid values",
  NO_SPREAD: "all values in the middle half are equal (IQR is 0)",
  TOO_FEW_PAIRS: "fewer than 5 rows with both values",
  NO_VARIANCE: "one column has the same value in every row",
  NON_FINITE: "the values are too large to calculate",
  COLUMN_LIMIT: "not analyzed because of the column limit",
  NO_DATE_COLUMN: "the dataset has no date column",
  NO_USABLE_DATE_COLUMN: "no date column has enough data",
  NO_VALID_DATES: "no valid dates",
  INSUFFICIENT_PERIODS: "fewer than 4 time periods with data",
  TOO_MANY_PERIODS: "too many time periods to summarize",
  NOT_ENOUGH_GROUPS: "fewer than 2 groups with data",
  SINGLE_VALUE: "only one distinct value",
  HIGH_CARDINALITY: "more than 25 distinct values",
  IDENTIFIER: "identifier columns are not compared",
});
export const reasonText = (code) => REASON_TEXT[code] ?? "not enough suitable data";
