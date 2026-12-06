# Activity API (Day 12)

Base path `/api`, standard envelope `{ success, data }` / `{ success: false, error: { code, message } }`.

## GET /api/activity?limit=
The most recent real events for the dashboard, newest first. `limit`: whole number 1 to 50, default 10; anything else is
INVALID_PAGINATION (400). DATABASE_UNAVAILABLE 503 when the database is down.

Result: `{ events: [...], limit }`. Each event:

| Field | Meaning |
|---|---|
| `id` | `<type>:<record id>`, unique and stable |
| `type` | `dataset_uploaded`, `analysis_completed` or `report_generated` |
| `timestamp` | ISO time: `Dataset.createdAt`, `AnalysisResult.computedAt`, `Report.generatedAt` |
| `datasetId`, `datasetName` | the dataset the event is about |
| `reportId` | the report for `report_generated`, otherwise `null` |
| `description` | readable sentence, e.g. `Uploaded sales.csv (120 rows, 6 columns)` |

Nothing is stored for the feed: events are derived on every request from existing records (no audit log). Each analysis
version is one event; only reports with status `generated` count. Because the records are the source, deleting a dataset or a
report also removes its events. Ties in time are ordered by `id`, so the order is always the same.

## DELETE /api/datasets/:id (extended on Day 12, see D92)
Unchanged request and response (`{ datasetId, deleted: true }`). It now also removes, in this order: the stored original file,
the AI conversations and messages, the reports (PDF files first, then records), the saved analysis versions, and finally the
Dataset record. A failure in any step returns an error and keeps the Dataset record; every step is safe to repeat, so pressing
Delete again finishes the job.
