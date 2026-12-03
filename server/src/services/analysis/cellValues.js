import { isMissingValue } from "../../utils/missingValues.js";

// How Day 7 reads a raw cell. Strategies and charts both use these two functions, so a table
// and a chart built from the same column always agree. The raw cell itself is never changed.

/** The cell as a finite number, or null when it is missing or not a finite number. */
export function readNumber(cell) {
  if (isMissingValue(cell)) return null;
  const value = typeof cell === "number" ? cell : Number(String(cell).trim());
  return Number.isFinite(value) ? value : null;
}

/**
 * The cell as a category label, or null when it is missing. Trimmed and case-sensitive,
 * exactly like the categorical statistics (StatisticsStrategy): "North" and "north" differ.
 */
export function readCategory(cell) {
  if (isMissingValue(cell)) return null;
  return String(cell).trim();
}

/** Orders two text labels the same way everywhere (no locale, so output is deterministic). */
export function compareLabels(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
