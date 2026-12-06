// Display rules for the dashboard's recent activity (Day 12). Pure functions, tested with node --test.
// The server sends real events: { id, type, timestamp, datasetId, datasetName, reportId, description }.

export const ACTIVITY_LABELS = Object.freeze({
  dataset_uploaded: "Dataset uploaded",
  analysis_completed: "Analysis completed",
  report_generated: "Report generated",
});

export const activityLabel = (type) => ACTIVITY_LABELS[type] ?? "Activity";

/** The page an event opens: a report opens its details, an analysis the Analysis page, an upload the preview. */
export function activityLink(event) {
  const dataset = encodeURIComponent(event.datasetId);
  if (event.type === "report_generated" && event.reportId) return `/reports/${encodeURIComponent(event.reportId)}`;
  if (event.type === "analysis_completed") return `/datasets/${dataset}/analysis`;
  return `/datasets/${dataset}`;
}
