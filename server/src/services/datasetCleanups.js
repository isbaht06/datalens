// What else is removed when a dataset is deleted (Day 12, decision D82/D92).
// Each entry is a function (datasetId) => Promise that deletes the records (and files) belonging to
// that dataset. They are passed to createDatasetService({ relatedCleanups }) and run AFTER the stored
// dataset file is removed and BEFORE the Dataset record is deleted, so a failure keeps the record and
// the whole delete can be retried. Every entry is safe to repeat.
// Order matters: reports first (they point at an analysis), then the saved analyses; the chat history
// is independent of both.
export function buildDatasetCleanups({ conversationService, reportService, analysisService }) {
  return [
    (datasetId) => conversationService.deleteForDataset(datasetId),
    (datasetId) => reportService.deleteForDataset(datasetId),
    (datasetId) => analysisService.deleteForDataset(datasetId),
  ];
}
