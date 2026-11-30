// Display helpers for the Data Quality and Outliers tabs. Plain functions (node --test).

/** Why an outlier check was skipped for a column, in plain words. */
export function skipReasonText(code, minValues = 4) {
  if (code === "TOO_FEW_VALUES") return `Fewer than ${minValues} valid values`;
  if (code === "NO_SPREAD") return "Q1 and Q3 are equal (IQR is 0), so the fences cannot be set";
  return "Not analyzed";
}

/** A cell from the duplicate examples: null means the cell is missing. */
export const cellText = (value) => (value === null || value === undefined ? "(empty)" : String(value));

/** First few cells of an example row, "A · B · (empty) …" */
export function rowPreview(values, max = 6) {
  const shown = values.slice(0, max).map(cellText).join(" · ");
  return values.length > max ? `${shown} …` : shown;
}

/** Width of a bar for a percentage: clamped to 0-100, and a tiny non-zero value stays visible. */
export function barWidth(percent) {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.min(100, Math.max(2, percent));
}
