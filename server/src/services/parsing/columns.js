// Column header handling shared by every parser.
// Blank and duplicate headers are given unique working names, and the header text exactly
// as it appears in the file is always kept in `originalName`

// Column shape: { index, name, originalName, renamed, reason }
//   name         unique working name used by the app ("Column 3", "Sales_2")
//   originalName header text exactly as in the file ('' when blank)
//   renamed      true only when a blank or duplicate header had to be renamed
//   reason       'blank' | 'duplicate' | null

const NUMERIC_PATTERN = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

const toText = (value) => (value === null || value === undefined ? '' : String(value));
const isBlank = (value) => toText(value).trim() === '';
const isNumeric = (value) => typeof value === 'number' || NUMERIC_PATTERN.test(toText(value).trim());

/**
 * A header row is usable when at least one cell has text and the filled cells are not all
 * numbers. A first row made only of numbers is treated as data, i.e. the file has no headers.
 */
export function isHeaderRowUsable(rawHeaders) {
  const filled = rawHeaders.filter((cell) => !isBlank(cell));
  if (filled.length === 0) return false;
  return !filled.every(isNumeric);
}

/** Turns raw header cells into columns with unique names and the original-name mapping. */
export function buildColumns(rawHeaders) {
  const used = new Set();

  return rawHeaders.map((cell, index) => {
    const originalName = toText(cell);
    const trimmed = originalName.trim();
    const blank = trimmed === '';
    const base = blank ? `Column ${index + 1}` : trimmed;

    // Add _2, _3, ... until the name is unique (this also covers generated names).
    let name = base;
    let suffix = 2;
    while (used.has(name)) {
      name = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(name);

    const reason = blank ? 'blank' : name !== base ? 'duplicate' : null;
    return { index, name, originalName, renamed: reason !== null, reason };
  });
}