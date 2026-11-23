import { isBlankCell } from "./rowUtils.js";

// Column header handling shared by every parser.
// Blank and duplicate headers are given unique working names, and the header text exactly
// as it appears in the file is always kept in `originalName`

// Column shape: { index, name, originalName, renamed, reason }
//   name         unique working name used by the app ("Column 3", "Sales_2")
//   originalName header text exactly as in the file ('' when blank)
//   renamed      true only when a blank or duplicate header had to be renamed
//   reason       'blank' | 'duplicate' | null

const NUMERIC_PATTERN = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
const LABEL_NUMBER_PATTERN = /^\d{1,4}$/; // whole numbers 0-9999, e.g. 2023 or 7

const toText = (value) =>
  value === null || value === undefined ? "" : String(value);
const isNumeric = (value) =>
  typeof value === "number" || NUMERIC_PATTERN.test(toText(value).trim());

// A numeric cell that could plausibly be a column label: a whole number of at most 4 digits.
function isLabelLikeNumber(cell) {
  if (typeof cell === "number")
    return Number.isInteger(cell) && cell >= 0 && cell <= 9999;
  return LABEL_NUMBER_PATTERN.test(toText(cell).trim());
}

/**
 * Decides whether the first row can be used as column names (decision D20).
 *  - blank row                                   -> not usable
 *  - at least one text cell                      -> usable
 *  - only numbers: usable ONLY if they look like labels (whole numbers up to 4 digits,
 *    all different), e.g. 2023, 2024, 2025 or 1..12. Decimals, negatives, scientific
 *    notation, long numbers (IDs) or repeated numbers look like data -> not usable.
 * Trade-off: a headerless file whose first row is small distinct whole numbers is read as
 * having those numbers as headers.
 */
export function isHeaderRowUsable(rawHeaders) {
  const filled = rawHeaders.filter((cell) => !isBlankCell(cell));
  if (filled.length === 0) return false;
  if (!filled.every(isNumeric)) return true;

  const allLabelLike = filled.every(isLabelLikeNumber);
  const allDistinct =
    new Set(filled.map((cell) => toText(cell).trim())).size === filled.length;
  return allLabelLike && allDistinct;
}

/** Turns raw header cells into columns with unique names and the original-name mapping. */
export function buildColumns(rawHeaders) {
  const used = new Set();

  return rawHeaders.map((cell, index) => {
    const originalName = toText(cell);
    const trimmed = originalName.trim();
    const blank = trimmed === "";
    const base = blank ? `Column ${index + 1}` : trimmed;

    // Add _2, _3, ... until the name is unique (this also covers generated names).
    let name = base;
    let suffix = 2;
    while (used.has(name)) {
      name = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(name);

    const reason = blank ? "blank" : name !== base ? "duplicate" : null;
    return { index, name, originalName, renamed: reason !== null, reason };
  });
}
