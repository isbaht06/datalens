# DataLens API - PDF reports (Day 11)

All responses (except the PDF bytes) use the standard envelope: `{ "success": true, "data": ... }` or
`{ "success": false, "error": { "code", "message" } }`. `:id` is the dataset id, `:reportId` a report id (24 hex characters).
A report is always built from the dataset's NEWEST saved analysis; nothing is recalculated, estimated or typed in.

## POST /api/datasets/:id/reports
Body:
```json
{
  "title": "optional, 1-120 characters",
  "sections": ["overview", "statistics", "quality", "patterns", "outliers", "charts", "aiSummary"],
  "charts": [ { "type": "bar", "x": 1, "y": 4, "agg": "sum", "limit": 10 } ]
}
```
- `sections`: at least one, no repeats, any order (the PDF always uses the order above).
- `charts`: 1 to 6 chart requests, written exactly like the query of `GET /api/datasets/:id/charts` (`type`, `x`, `y`, `agg`, `bins`, `granularity`, `limit`; columns by index). Required when `charts` is a section, not allowed without it.
- `aiSummary` asks Gemini (the Day 9 assistant, same grounding rules) for a short summary, printed in a box labelled "AI-generated summary - not a calculated result".

Status 201, `data` is the report (never contains a file name on disk or a path):
```json
{
  "reportId": "...", "datasetId": "...", "analysisId": "...", "analysisVersion": 1,
  "title": "...", "datasetName": "sales.csv", "sheetName": null,
  "sections": ["overview"], "charts": [], "chartCount": 0,
  "status": "generated", "pageCount": 4, "sizeBytes": 17612, "fileName": "datalens-title.pdf",
  "errorMessage": null, "createdAt": "...", "generatedAt": "..."
}
```
`status` is `generating`, `generated` or `failed`. A `generated` report always has its PDF on disk.

Check order: invalid dataset id (400) -> invalid body (400) -> AI summary without a key (503) -> database down (503) -> unknown dataset (404) -> never analyzed (404) -> analysis too old for a section (409) -> stored file problems -> unsuitable chart (400) -> AI errors -> PDF problems (500). Everything up to the AI errors leaves NO record and NO file.

| Code | Status | Meaning |
|---|---|---|
| INVALID_DATASET_ID | 400 | Dataset id is not 24 hex characters |
| INVALID_REPORT_REQUEST | 400 | Bad body (message says which rule) |
| INVALID_CHART_REQUEST | 400 | A chart cannot be drawn from this data (same messages as the Visualizations tab) |
| AI_NOT_CONFIGURED | 503 | `aiSummary` selected but there is no `GEMINI_API_KEY` |
| AI_RATE_LIMITED / AI_TIMEOUT / AI_UNAVAILABLE / AI_BAD_RESPONSE | 429 / 504 / 502 / 502 | Gemini problems (also when the model says it cannot summarize) |
| DATABASE_UNAVAILABLE | 503 | MongoDB is not reachable |
| DATASET_NOT_FOUND | 404 | No such dataset |
| ANALYSIS_NOT_FOUND | 404 | The dataset was never analyzed |
| ANALYSIS_OUTDATED | 409 | The newest analysis lacks results a selected section needs (saved before Day 6/7); run the analysis again |
| REPORT_GENERATION_FAILED | 500 | The PDF could not be drawn or saved; a record with status `failed` and its message stays in the history |

## GET /api/reports?page=&limit=&datasetId=
Report history, newest first (default limit 10, max 100; invalid paging is rejected with INVALID_PAGINATION, not clamped).
`datasetId` is optional. Result: `{ reports: [...], page, limit, totalReports, totalPages }`.

## GET /api/reports/:reportId
One report (the object above). INVALID_REPORT_ID 400, REPORT_NOT_FOUND 404.

## GET /api/reports/:reportId/preview  and  GET /api/reports/:reportId/download
The PDF bytes (`Content-Type: application/pdf`). `preview` sends `Content-Disposition: inline`, `download` sends
`attachment`; both: `Cache-Control: private, no-store`, file name `datalens-<title-slug>.pdf`.
Errors use the JSON envelope: INVALID_REPORT_ID 400, REPORT_NOT_FOUND 404, REPORT_NOT_READY 409 (status is not `generated`),
REPORT_FILE_MISSING 404 (the stored PDF is gone: generate the report again).
The global Helmet headers (`X-Frame-Options: SAMEORIGIN`, CSP `frame-ancestors 'self'`) are unchanged. The client therefore
fetches the PDF with axios and shows it from a `blob:` URL of its own page instead of framing the API URL.

## DELETE /api/reports/:reportId  (Day 12)
Deletes one report: the stored PDF FIRST, then the record (same order as dataset deletion, D39). Result:
`{ reportId, deleted: true }`. A PDF that is already missing counts as deleted. Errors: INVALID_REPORT_ID 400,
REPORT_NOT_FOUND 404 (also on a second delete), DATABASE_UNAVAILABLE 503, REPORT_DELETE_FAILED 500 (the PDF could not be
removed; the record is kept and the delete can be repeated). A report in any status can be deleted, `failed` ones included.
Deleting a report does not touch its dataset or analysis. Reports are also removed (record and PDF) when their dataset is deleted.

## Storage
PDFs are written once (flag `wx`) to `server/reports/<reportId>.pdf` (folder configurable with the optional `REPORT_DIR`, gitignored),
named only from the report id. They survive a server restart; on ephemeral cloud hosting they would not (same limit as uploads).
