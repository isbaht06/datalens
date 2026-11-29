// Helpers that make datasets easy to tell apart and to navigate to. Plain functions,
// tested with node --test. Duplicate uploads stay separate records, so a file name alone
// is not enough to identify one.

/** Route of a dataset's analysis page, built from its real id: /datasets/<id>/analysis. */
export function analysisPath(id) {
  return `/datasets/${encodeURIComponent(id)}/analysis`;
}

/** The last 6 characters of the id ("…a1b2c3"): short, and different for records created in turn. */
export function shortDatasetId(id) {
  const text = String(id ?? "");
  return text.length > 6 ? text.slice(-6) : text;
}

/** "15 Jun 2026, 12:00:45": like formatUploadDate, but with seconds. "Unknown" if invalid. */
export function formatUploadDateTime(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

/** Key that says "same file and worksheet": two datasets with the same key look alike in the list. */
export const nameKey = (dataset) =>
  `${dataset.originalName}\u0000${dataset.sheetName ?? ""}`;

/** The name keys that occur more than once in this list (the page being shown). */
export function repeatedNameKeys(datasets) {
  const counts = new Map();
  for (const dataset of datasets) {
    counts.set(nameKey(dataset), (counts.get(nameKey(dataset)) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count > 1).map(([key]) => key));
}
