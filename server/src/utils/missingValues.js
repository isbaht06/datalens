import { isBlankCell } from "../services/parsing/rowUtils.js";

// The ONE rule for "is this cell missing?", shared by type inference and the
// missing-value analysis (Day 6), so every part of DataLens agrees.
//
// Missing:      null, undefined, empty or whitespace-only text (the existing isBlankCell rule),
//               a number that is NaN, and the text placeholders NA, N/A, NULL and NaN
//               (any case, surrounding spaces ignored).
// NOT missing:  0, false, "0", "None", "-", "?" and any other text.
// The raw cell is never changed: the stored file and the rows endpoint keep the original text.
// Trade-off: a real category called "NA" (Namibia, North America) counts as missing.

const PLACEHOLDERS = new Set(["na", "n/a", "null", "nan"]);

/** The placeholders above, for documentation and the UI. */
export const MISSING_PLACEHOLDERS = Object.freeze(["NA", "N/A", "NULL", "NaN"]);

export function isMissingValue(cell) {
  if (isBlankCell(cell)) return true;
  if (typeof cell === "number") return Number.isNaN(cell);
  return (
    typeof cell === "string" && PLACEHOLDERS.has(cell.trim().toLowerCase())
  );
}
