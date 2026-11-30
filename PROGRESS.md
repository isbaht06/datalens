# DataLens – PROGRESS

**Current stage:** Day 6 – Missing values, duplicates and IQR outliers (COMPLETE, verified; branch day-06-quality, merge and tag day-06-complete in progress). Day 5 is complete and tagged day-05-complete.

## Day tracker

| Day | Focus                                                  | Status                         |
| --- | ------------------------------------------------------ | ------------------------------ |
| 1   | Repo, React/Vite/Tailwind, Express, CORS, health check | Complete (verified 2026-11-16) |
| 2   | UI shell + route skeletons                             | Complete (verified 2026-11-21) |
| 3   | Upload + validation (Factory Method parsers)           | Complete (verified 2026-11-24) |
| 4   | MongoDB Atlas, Dataset model, preview/profiling        | Complete (verified 2026-11-28) |
| 5   | Statistics (Strategy pattern begins)                   | Complete (verified 2026-11-29) |
| 6   | Missing/duplicates/outliers                            | Complete (verified 2026-11-30) |
| 7   | Patterns/trends/charts (+ chart download)              | Not started                    |
| 8   | Data Explorer                                          | Not started                    |
| 9   | Gemini backend                                         | Not started                    |
| 10  | Assistant UI + chat persistence                        | Not started                    |
| 11  | PDF reports (Decorator pattern)                        | Not started                    |
| 12  | History, deletion, activity                            | Not started                    |
| 13  | E2E testing, security, UML update                      | Not started                    |
| 14  | Docs, demo, viva notes                                 | Not started                    |

## Decisions log

- D1: Node ES modules on server and client.
- D2: API envelope: `{success:true,data}` / `{success:false,error:{code,message}}`.
- D3: Tests use Node's built-in test runner + supertest.
- D4: Max upload 5 MB, set by `MAX_UPLOAD_MB`, shown in UI via `GET /api/config`.
- D5: MongoDB Atlas only; CSV and XLSX only (no XLS).
- D6: Design patterns, each built at its planned stage:
  - Factory Method – CSV/XLSX parsers (Day 3)
  - Strategy – analysis algorithms and chart aggregation (Days 5–7)
  - Decorator – optional PDF report sections (Day 11)
- D7: Express controllers are modules named after the UML control classes.
- D8: CORS is NOT authentication. It is a browser rule that stops other websites from reading our API through a visitor's browser. curl, Postman and scripts ignore it. DataLens has no login by design, so anyone who can reach the server can call the API; this is acceptable for a local course demo only.
- D9: Project folder is C:\dev\datalens (outside OneDrive-synced folders). Folders are created with New-Item -ItemType Directory -Force.
- D10: Git/GitHub workflow: private repo `datalens` on the student's own GitHub account; commit author is the student's own name/email (repo-local git config). Day 1 commits go directly to `main`. From Day 2: one branch per day (`day-NN-topic`), small commits with prefixes (feat/fix/docs/test/chore), merged to `main` by Pull Request after the student verifies; tag `day-NN-complete` only after verification.
- D11: Route naming. Dataset pages are `/datasets/:id/analysis`, `/datasets/:id/explorer` and `/datasets/:id/assistant` (`explorer`, not `explore` as written in architecture section 9). Sidebar entry routes `/analysis`, `/explorer` and `/assistant` hold no page logic: they navigate to the matching dataset page when a dataset is selected, otherwise show a dataset-selection/empty state. One implementation per page, no duplicates.
- D12: Day 2 shell has no topbar search until Day 4 (needs the datasets API), no Settings/bell/avatar/Upgrade. Sidebar footer shows a live API status from /api/health. Landing page is static marketing copy only and sits outside the dashboard shell.
- D13: Landing/marketing copy must map to the nine FRs only (no sharing, no accuracy or analytics claims, "AI" used only for the assistant). The shared Button is inert while `loading` or `disabled`: links render as a disabled button and cannot navigate.
- D14: Dataset limits default to 5 MB, 100,000 rows and 200 columns (`MAX_UPLOAD_MB`, `MAX_ROWS`, `MAX_COLUMNS`).
- D15: Day 3 validates and parses the uploaded file in memory and returns a summary; it does not persist. Day 4 saves the unchanged original file plus the Dataset record, reusing the same parsing code. The Day 3 success screen has no "View Dataset" button.
- D16: SheetJS installed from cdn.sheetjs.com, pinned 0.20.3. Source and version verified on the official docs page (docs.sheetjs.com, Node installation, updated Aug 3, 2026): the CDN is authoritative and the npm registry copy is stuck at 0.18.5. Loaded via CommonJS `createRequire`, as the SheetJS docs recommend for Node.
- D17: Factory Method for parsers, with these exact names: Parser, CsvParser, XlsxParser (products); ParserCreator, CsvParserCreator, XlsxParserCreator (creators); DatasetController is the client. UML section 1.6 and the class diagram must be updated (U2/U4).
- D18: Header normalisation keeps a mapping. Each column is { index, name, originalName, renamed, reason }: blank headers become "Column N", duplicates get a suffix (\_2, \_3); originalName is the header text exactly as in the file. Stored in the Dataset record from Day 4.
- D19: Oversize safeguards: Multer hard limit is the size safeguard, Multer hard limit with one file, row-capped parsing through the parser contract in D21 (PapaParse step/abort, SheetJS sheetRows and a single selected sheet), column count checked before data rows. Known limit: a compressed XLSX under 5 MB can inflate in memory (zip-size pre-check to review on Day 13).
- D20: Header usability: a header row is unusable if blank, or if all its filled cells are numbers that do not look like labels. Whole numbers of up to 4 digits that are all different (2023, 2024, 2025; months 1-12) are accepted as column names. Decimals, negatives, scientific notation, numbers longer than 4 digits and repeated numbers look like data and get NO_HEADERS. Known trade-off: a headerless file whose first row is small distinct whole numbers is read as having those numbers as headers (to be visible in the Day 4 preview).
- D21: Row limits count real records only (non-blank rows). Parser contract: parse(buffer, {sheet, maxRecords, scanLimit}) returns raw rows plus `truncated`. A parser must stop once it has seen more than maxRecords non-blank rows or scanLimit raw rows (scanLimit = 2 x MAX_ROWS) and set truncated: true. ParserCreator rejects truncated files as TOO_MANY_ROWS, so data is never silently cut off.
- D22: uploadErrors.js builds the existing Day 1 AppError(statusCode, code, message). AppError.js and errorHandler.js are unchanged; tests lock the constructor contract and the error envelope.
- D23: CSV reading rules (CsvParser): decoded as UTF-8 (BOM removed) with a Windows-1252 fallback; UTF-16, binary data and ZIP/PDF/old-Office files renamed to .csv are rejected as INVALID_CONTENT; delimiter (comma, semicolon, tab or pipe) detected from the first 64 KB / 10 non-blank rows, with blank lines skipped because PapaParse's own guess is confused by them; values kept as text exactly as written; blank lines before the header skipped; an unclosed quote is INVALID_CONTENT while other recoverable quote oddities are tolerated; follows the D21 contract using PapaParse step/abort.
- D24: XLSX reading rules (XlsxParser): the first worksheet is used unless one is named; an unknown name is SHEET_NOT_FOUND (400) listing the available sheets; sheetNames is always returned. Only the chosen sheet is read, and only the header plus scanLimit rows (SheetJS sheetRows). If SheetJS reports the sheet extends past that (!fullref), the file is truncated and the creator rejects it as TOO_MANY_ROWS. Known trade-off: a sheet whose declared range extends past the scan limit with only blank formatted cells is also rejected. Numbers and booleans stay native, text is untouched, formulas give saved results, and date-formatted cells become ISO text by serial-number arithmetic (no time zones). .xls and password-protected files (OLE signature) are rejected as INVALID_CONTENT.
- D25: Upload API: POST /api/datasets/upload (multipart, field "file", optional text field "sheet"). Multer memory storage with MAX_UPLOAD_MB; one file only; extension checked before reading, then the parser verifies real content. parserSelector.js maps extension to creator (CsvParserCreator or XlsxParserCreator). Multer errors map to FILE_TOO_LARGE (413) and INVALID_UPLOAD (400). The response returns fileName, sizeBytes, fileType, sheetName, sheetNames, rowCount, columnCount, columns and a 10-row preview. Nothing is persisted until Day 4.
- D26: Synthetic fixtures live in /sample-data and are generated by server/scripts/generateFixtures.js (npm run fixtures); sample-data/TEST_NOTES.md holds hand-calculated expected upload results and analysis values (roadmap sets A to G plus header-handling files). Oversized files are tested on demand, not stored. Step 7's UI design decision will be D27.
- D27: Upload screen (client/src/features/upload): one page with states idle, selected, uploading, success and error variants (invalid format, empty, failed with retry). Limits come from GET /api/config; browser-side checks (type, empty, size) give instant feedback and the server stays the authority, its messages shown as written. useUpload ignores answers to outdated requests. Choosing another worksheet re-uploads with the "sheet" field. "Continue to dataset" is disabled until Day 4 because nothing is persisted yet. Shared Button/Card/ErrorState components were not reused (their props were not known when the page was written); a later cleanup may swap them in.
- D28: docs/uml-notes.md is the single working note for UML-facing design (pattern roles, class-to-code mapping, call flow, differences from the submitted diagrams, viva Q&A); it was checked against the real classes on Day 3. Extend it as Strategy and Decorator are built.
- D29: Dataset rows are NOT copied into MongoDB. MongoDB stores metadata, the column mapping and the limits in force at upload time. Row endpoints re-parse the stored original file (`server/uploads/<id>.<ext>`) with the same Factory Method code and the stored sheet name, using the stored limits so older datasets still reopen if .env limits change later. Trade-off: each row request re-parses the file (fine within 5 MB / 100,000 rows; an in-memory cache can be added if needed).
- D30: A file is saved only after parseFile() succeeds, so rejected uploads never touch disk. The stored name is `<ObjectId><allowed extension>`; the user's filename is display data only (no path traversal). Order: write file, then save the Dataset record; if the database save fails, delete the file just written and return an error. Local-disk storage is a demo limitation (cloud hosting needs object storage), to be documented in the README.
- D31: Tests stay offline. `createApp()` accepts an optional dataset service; tests inject an in-memory fake and production uses MongoDB. Parser tests are unchanged; upload tests get deliberate, reviewed updates (datasetId in the response, possibly status 201). The real Atlas flow is verified manually (restart test).
- D32: The server connects to Atlas in server.js before app.listen (createApp() stays database-free) and exits with a clear message if it cannot connect. Mongoose ^9.13.1. On the developer machine Node's SRV lookup failed (querySrv ECONNREFUSED) even though nslookup worked, so server/.env uses the standard mongodb:// connection string with the three shard hosts and replicaSet (never committed). /api/health returns `database` (connected/disconnected/connecting/disconnecting) separately from `status`. Troubleshooting for the README: SRV failures, port 27017 blocked on some networks (use a phone hotspot), and a mistyped replicaSet value causing Server selection timed out.
- D33: The Dataset record (server/src/models/Dataset.js) stores `storedFileName` instead of the absolute `storedPath` in the architecture draft; the full path is built from the configured upload directory, so the project can move folders or machines. Schema rules: storedFileName must match `<24-hex>.(csv|xlsx)` AND equal exactly `<_id>.<fileType>`; columns.length must equal columnCount; column indexes must be 0..n-1 in order; working names must be unique. The rules are path validators (not pre('validate') hooks) so validateSync() runs them in offline tests. Also stored: the column mapping (D18, plus `type`, filled by Step 9), sheetName/sheetNames, dimensions, upload-time `limits` (D29) and `status` (uploaded, analyzing, analyzed, failed; the U3 lifecycle).
- D34: Offline schema tests (D31) do not prove real persistence. Real MongoDB tests are added later in Day 4 as an explicit, opt-in script (`npm run test:db`, outside the default `npm test`), using a separate database (`datalens_test`) so the real `datalens` data is never touched. They must verify save, retrieve by id, listing newest first, and that a dataset reopens with its stored file after a server restart (the Day 4 checkpoint, also repeated by hand in Step 11).
- D35: Original uploads are stored by server/src/services/storage/fileStorage.js (saveOriginalFile, readOriginalFile, deleteOriginalFile, resolveStoredPath). Files are named only from a dataset id and file type (`<24-hex id>.csv|xlsx`), re-checked against a strict pattern on every call (no path traversal), written unchanged with the exclusive `wx` flag (never overwritten), and a missing file gives STORED_FILE_MISSING (404). `config.uploadDir` defaults to server/uploads, resolved from server/ (not the terminal's folder), and can be changed with the optional UPLOAD_DIR variable. Tests use a temporary folder, never the real uploads folder.
- D36: Offline model tests call the async `doc.validate()` (no database needed) instead of `validateSync()`, which Mongoose 9 deprecates and Mongoose 10 removes.
- D37: `createApp({ datasetService })` injects the dataset service (D31); the default is the real MongoDB-backed service (services/datasetService.js), tests inject tests/helpers/fakeDatasetService.js. createDataset() checks the database connection first (503 DATABASE_UNAVAILABLE, nothing written), creates the ObjectId, saves the file unchanged (D30, D35), then the Dataset record; if the save fails the file is deleted, connection-type errors become 503 and other errors pass through. Routes and controller are factories (createApiRoutes, createDatasetRoutes, createUploadDataset). The upload now returns 201 with datasetId, status and createdAt added to the Day 3 fields. DATABASE_UNAVAILABLE is created in the service, not in uploadErrors.js (upload-validation codes). Test baseline after Step 7: 185 pass.
- D38: Dataset API contract. GET /api/datasets (newest first, `_id` tie-break; default limit 10, max 100), GET /api/datasets/:id (metadata and column profile), GET /api/datasets/:id/rows (default limit 50, max 200; each row is `{ rowNumber, values }`, rowNumber 1-based among real records; a page past the end gives 200 with an empty list), DELETE /api/datasets/:id (200 with `{ datasetId, deleted: true }`). All use the standard envelope and never expose storedFileName, limits or server paths. Invalid page or limit is REJECTED with INVALID_PAGINATION (400), not clamped; only plain digits are accepted and page is capped at 1,000,000. Unknown query keys (search, sortBy, filters) are ignored until Day 8.
- D39: Delete removes the stored file FIRST, then the record. A file delete failure other than "already missing" returns an error and keeps the record, so a retry works. A missing file counts as already deleted, so retrying a half-finished delete succeeds. A failed record delete returns an error and can be retried the same way. Only the file named by that dataset's own storedFileName is ever touched, so other datasets are unaffected. A marked spot is left for Day 12 related records (analysis results, chat messages, reports). The worksheet re-upload problem (see Unresolved) stays scheduled for Step 10.
- D40: Dataset endpoint errors live in utils/datasetErrors.js (INVALID_DATASET_ID 400, INVALID_PAGINATION 400, DATASET_NOT_FOUND 404, STORED_FILE_UNREADABLE 500, DATABASE_UNAVAILABLE 503); STORED_FILE_MISSING (404) stays in fileStorage.js. uploadErrors.js stays dedicated to upload validation. datasetService.js moves to datasetError('DATABASE_UNAVAILABLE') in Step 8c.
- D41: Rows are read by re-parsing the stored file with the same Factory Method code, the stored sheetName and the stored limits, then the row and column counts are checked against the record (a mismatch is STORED_FILE_UNREADABLE, never wrong data). No cache until Step 11 measures a large file. Test baseline after Step 8c: 245 pass.
- D42: Step 8c refinements to D38-D41. An invalid dataset id gives INVALID_DATASET_ID (400) BEFORE the connection check, so it never depends on the database; for valid ids a down database gives 503 before any model call. deleteDataset rebuilds the file name from the record's own \_id and fileType (buildStoredFileName) instead of trusting storedFileName, so a damaged record can only ever delete its own file. getDatasetRows returns datasetId itself (the controller adds nothing). The shared fake model (tests/helpers/fakeDatasetModel.js) is used by datasetServiceQueries.test.js; the Step 7 datasetService.test.js keeps its own inline fake and is unchanged.
- D43: Step 8d endpoints. Routes under /api/datasets: GET / (history), POST /upload, GET /:id, GET /:id/rows, DELETE /:id. Handlers are factories (createListDatasets, createGetDataset, createGetDatasetRows, createDeleteDataset, createUploadDataset). Pagination is validated in the controller before the service; the dataset id is validated in the service (D42). HTTP tests use two styles: a stub service (tests/helpers/fakeDatasetService.js, now with call recording and overridable list/get/rows/delete; createDataset unchanged) for controller wiring and unexpected-error handling, and the real service with the fake model and a temporary folder for full flows (round trip, worksheet selection, delete isolation, 503, missing and unreadable files, no internal fields in any response). Test baseline after Step 8d: 268 pass.
- D44: Column type inference (Step 9). Runs once at upload in createDataset on the full parsed rows (services/profiling/inferColumnTypes.js, plus utils/missingValues.js as the single "missing" rule) and is saved in columns[].type; it never changes the rows or the stored file. Types: numeric, identifier, date, boolean, categorical, or null (every cell missing). A column gets a type only if EVERY non-missing value fits (100% rule), otherwise categorical. Precedence: boolean, date, numeric/identifier, categorical. Missing: null, blank text, NaN, and the placeholders NA, N/A, NULL, NaN (any case; None, -, ? and 0 are NOT missing). Boolean: native booleans or text true/false only (yes/no, Y/N and 0/1 are not). Date: ISO only, YYYY-MM-DD or YYYY/MM/DD with the same separator, optional time with Z or an offset, strictly validated; DD/MM/YYYY and MM/DD/YYYY stay categorical. Numeric: native finite numbers or plain text numbers; 1,234, 12% and $5 are not numeric. Identifier: a would-be numeric column whose name has the word id, code, zip(code), postal(code), phone, mobile or cnic, or with a leading-zero value (007), or an integer of more than 15 digits. The leading-zero and name rules are HEURISTICS (a real count written 007, or a measure named "Code", is misclassified). Analysis days (5-7) must use isNumericMeasure(column), which is true only for numeric, so identifiers are excluded from mean, SD, quartiles, IQR outliers, correlation and histograms. Datasets saved before Step 9 keep type null (no backfill); the analysis may infer from the rows if needed. POST /upload still returns columns without types; GET /api/datasets/:id returns them. Trade-off: a real category called NA counts as missing.Compact dates such as 20240105 are plain whole numbers, so they are numeric, not dates. Test baseline after Step 9: 307 pass.
- D45: Step 10 client. The preview page (/datasets/:id) loads GET /api/datasets/:id (overview, column profile with the detected types, original-name notes, and a warning when the header row is only small whole numbers, D20) and GET /api/datasets/:id/rows (paginated, page sizes 10/25/50/100, default 25). Pages are keyed by dataset id so another dataset never shows stale state. My Datasets (/datasets) is a real paginated list (10 per page, newest first) with an Open link per dataset and no delete (Day 12). The active dataset id is set when a dataset is uploaded or opened, and cleared when the API answers DATASET_NOT_FOUND or INVALID_DATASET_ID; the entry routes (/analysis, /explorer, /assistant) verify it with GET /api/datasets/:id before forwarding. The preview highlights blank cells only; per-column missing counts arrive with the Day 6 analysis. Loading/error panels are in features/datasets/StatePanels.jsx; the shared LoadingState/ErrorState were not reused because their props were not visible when this step was written. Client logic is plain .js tested with `node --test` (no new dependency); components are checked by ESLint, the build and the manual browser steps. Client baseline after Step 10: 33 tests.
- D46: Worksheet switching (fixes the D27 re-upload issue). A different worksheet uploads the file again as a new dataset and deletes the previous dataset ONLY after the new upload succeeded (features/upload/worksheetSwitch.js, DELETE /api/datasets/:id). A failed upload keeps the previous saved dataset on screen with an error banner; a failed delete (other than DATASET_NOT_FOUND) shows a notice and keeps the new result. A workbook therefore leaves one dataset, not one per switch. Known limits: there is no "discard" button for a mistaken upload (Day 12), and if the server saves a switch upload but the response is lost, the client keeps the previous dataset while the server keeps an extra one.
- D47: Step 10 corrections after the 17 browser checks. UI-02: the populated My Datasets card no longer has its own Upload Dataset button (the Topbar button, hidden only on /upload, and the empty-state button stay). UI-03: stat values wrap (break-words) so the Uploaded date is never cut off, and the overview grid is 2, 3 and 6 columns at base, md and 2xl. UI-06: Analysis, Data Explorer and AI Assistant use features/datasets/DatasetScope.jsx, which loads GET /api/datasets/:id once and shows the file name plus "Worksheet: X" (datasetLabel) instead of the raw id, with the same "Dataset not found" (clears the active id), loading and error-with-retry states as the preview; the preview header also shows datasetLabel and no raw id. Going through the sidebar costs two lightweight GET /api/datasets/:id calls (the entry check, then the page); accepted because it keeps the verified "No dataset selected" behaviour and avoids showing stale names from router state. UX-04 (worksheet selector in Dataset Preview) is DEFERRED; preferred design when done: persist the selection with PATCH /api/datasets/:id/worksheet (re-parse the stored file, re-infer types, one save, PATCH added to CORS), ideally before Day 5 so no analysis results exist to invalidate. Client baseline after corrections: 37 tests.
- D48: Real-database tests (decision D34, Step 11). `npm run test:db` runs server/tests-db/persistence.realdb.js: 10 tests with the real Mongoose model and the real dataset service against Atlas, in the SEPARATE database datalens_test (connect uses dbName and refuses to run unless the connected database is exactly datalens_test; the database is wiped at the start and the end, so it must never hold real data). Files go to a temporary folder, never server/uploads. The script is outside tests/ and not named \*.test.js, so `npm test` never runs it and stays offline. It covers: saving a real document and the unchanged original file, schema rules enforced on a real save, metadata and column types, rows from the stored file (CSV pages and an Excel worksheet with native numbers), newest-first history without overlap, survival of a disconnect and reconnect (a simulated restart) with DATABASE_UNAVAILABLE while disconnected, delete (document and file removed, others untouched, retry after a missing file), no orphan files, and a timing of rows requests on a 100,000-row file. Limit: the reconnect simulates a restart inside one Node process; a real server restart is checked by hand (Step 11 acceptance). D41 timing result: page 1 XX ms, last page XX ms on a 100,000-row file; decision: <no cache needed / add a cache in Day 8>.
- D49: Day 5 statistics. Strategy pattern: `AnalysisStrategy` (abstract: `key` getter, `analyze({columns, rows})`), `StatisticsStrategy` (concrete, key `statistics`), `AnalysisEngine` (context: validates and runs a list of strategies, returns `{ [key]: result }`); `createDefaultEngine()` in services/analysis/index.js is where Days 6-7 register their strategies. Numbers use small hand-written helpers (services/analysis/statisticsMath.js), NOT simple-statistics: quartiles by linear interpolation (Excel QUARTILE.INC, matches TEST_NOTES), SAMPLE standard deviation (n - 1; null for one value, 0 for a constant column), no rounding on the server, no NaN/Infinity in any result. Numeric statistics only for type `numeric` (isNumericMeasure); identifiers get distinct count and isUnique only; categorical keeps the top 10 values (ties by value) plus otherCount; boolean true/false counts; date earliest/latest as the original text plus spanDays (via parseIsoDate, new export of inferColumnTypes.js: offsets applied, no offset = UTC, never the server time zone). Columns whose stored type is null (saved before Step 9) are re-inferred from the rows.
- D50: Analysis storage and API. `AnalysisResult` (models/AnalysisResult.js): datasetId, version, strategies[], results (Mixed, one key per strategy), durationMs, computedAt; unique index (datasetId, version). Every run adds the next version, nothing is overwritten; GET returns the newest. `POST /api/datasets/:id/analyze` (201, runs synchronously) and `GET /api/datasets/:id/analysis` (404 ANALYSIS_NOT_FOUND when never analyzed). Status: analyzing while running, then analyzed or failed; a failed re-analysis keeps the previous version available. No lock against two simultaneous runs (the second may fail on the unique index and can be retried). Rows come from `parseStoredDataset()` (extracted from loadDatasetRows, same checks as the rows endpoint, D41). dbGuards.js (isConnectionProblem, run, requireValidId) moved out of datasetService.js so both services share it. Deleting a dataset must delete its AnalysisResult documents (Day 12 marked spot).
- D51: Day 5 client. features/analysis: useAnalysis (stored result via useAsyncData + a run state), AnalysisPanel (loading, never analyzed, running, error, result; Re-run), StatisticsView (summary cards and one table per column kind), analysisFormat.js (display rounding only). AnalysisPage no longer uses ComingSoon. Quality, patterns, outliers and visualization views arrive on Days 6-7 (no placeholder tabs). The missing-cell total in the summary cards is the sum of the per-column missing counts; duplicates and outliers are Day 6.
- D52: Day 5 UI refinements. The Dataset Preview header has a primary "Analyze Dataset" button (shown only after the dataset loaded) linking to `/datasets/<real id>/analysis` (`analysisPath`, features/datasets/datasetIdentity.js). My Datasets shows the upload time with seconds, and a short id ("ID …a1b2c3", full id in the tooltip) next to file names that repeat on the page. Duplicate uploads stay separate records. Delete UI still arrives on Day 12.
- D53: Duplicate rows (DuplicateRowsStrategy, key `duplicates`). Each cell is trimmed and compared as text in file column order; every missing form (blank, NA, N/A, NULL, NaN) is the same value; case matters; the first occurrence is not a duplicate. Result: counts, repeatedRowGroups, up to 10 examples with 1-based row numbers (same as the rows endpoint), values shortened to 60 characters. MissingValuesStrategy (key `missing`) uses the shared isMissingValue rule and reports totals, per-column counts, rowsWithMissing and the 10 worst rows.
- D54: IQR outliers (OutlierIqrStrategy, key `outliers`). Fences Q1 - 1.5 x IQR and Q3 + 1.5 x IQR with the Day 5 linear-interpolation quartiles; only `numeric` columns (isNumericMeasure); a column is skipped with a reason when it has fewer than 4 valid values (TOO_FEW_VALUES) or IQR 0 (NO_SPREAD); a value exactly on a fence is not an outlier; up to 10 examples, furthest first. Outliers are potential anomalies, not errors; data is never changed.
- D55: Backward compatibility. Day 5 versions have no `missing`, `duplicates` or `outliers` keys; the Analysis page shows a re-run notice for those tabs (hasQualityResults, hasOutlierResults in features/analysis/tabRules.js). No migration: re-running creates version n + 1. The Analysis page has Statistics, Data Quality and Outliers tabs, with the selected tab in the URL (?tab=). The engine now runs statistics, missing, duplicates and outliers, in that order (createDefaultEngine); AnalysisEngine, AnalysisResult and the endpoints did not change.
- D56: Day 6 UI fixes and a file-naming rule. UI-07: the tab bar scrolls sideways (overflow-x-auto), which makes vertical overflow "auto" too; the -mb-px on the tab buttons and the outer focus ring stuck out below the bar and produced a small vertical scrollbar, so there is no negative margin and the focus ring is inset. UI-08: in Data Quality the percentage and its bar share one table cell and the table is capped at max-w-2xl, so the columns stay close together. File naming rule (Windows is case-insensitive): never keep two files whose names differ only in letter case. An earlier analysisTabs.js next to AnalysisTabs.jsx made `import "./AnalysisTabs"` load the wrong file on Windows; the helper is now tabRules.js. Test baseline after Day 6: server 370, client 57.

## UML / documentation discrepancies to fix BEFORE SUBMISSION

- [ ] U1: Sequence Diagrams 1 and 5 show "SQLite DB"; project uses MongoDB Atlas. Relabel.
- [ ] U2: Section 1.6 says inheritance and abstract classes are not used. The patterns add inheritance (Parser, ParserCreator, AnalysisStrategy, ChartStrategy, ReportComponent). Rewrite 1.6 and update the class diagram.
- [ ] U3: State Transition Diagram shows Draft / Under Review / Published / Archived, which DataLens does not have. Redraw to the real lifecycles: dataset uploaded -> analyzing -> analyzed/failed; report generating -> generated/failed. (Student decision pending.)
- [ ] U4: Add pattern classes to the class diagram:
  - Factory Method: DatasetController -> ParserCreator (CsvParserCreator, XlsxParserCreator) creates Parser (CsvParser, XlsxParser)
  - Strategy: AnalysisController -> AnalysisEngine -> AnalysisStrategy (Statistics, MissingValues, DuplicateRows, OutlierIqr, Correlation, Trend, CategoryPattern); ChartStrategy (Bar, Line, Pie, Histogram, Scatter)
  - Decorator: ReportController -> ReportComponent; BaseReport; SectionDecorator (Overview, Statistics, Quality, Patterns, Outliers, Charts, AiSummary)
- [ ] U5: ChatMessage entity: UML has question + answer in one object; implementation stores one message per role. Align the diagram or document the difference.
- [ ] U6: Report should reference AnalysisResult (analysisId) as the aggregation shows; implementation must include it.
- [ ] U7: Assignment SSDs/use case include behaviours to implement: re-analyze, chart filter, Download Chart, report preview, regenerate report, analysis progress.
- [ ] U8: New pages beyond the 4 boundary classes (Landing, Preview, Explorer): footnote or add to diagram.
- Factory Method part of U2/U4 is documented in docs/uml-notes.md (Day 3); Strategy and Decorator classes still to add (Days 5–11), then update the Word document on Day 13.

## Observations

- BUG-05 (closed, not a defect): My Datasets showed three dl-months.xlsx records (Jan, 2 rows, 2026-11-28T15:12:08Z; Feb, 3 rows, 15:13:25Z; Jan, 18:28:55Z). The last Jan came from the separate workbook upload in browser test 10. The first Jan and the Feb were created 77 seconds apart, and their origin could not be established from timestamps alone. A controlled run (count before, upload the workbook once, switch Jan/Feb/Jan/Feb, recount) passed, so the upload-first/delete-after-success design (D46) works as intended and no persistence or cleanup change was made. The stored-file orphan check (datasets without a file, files without a dataset) was not reported, so stored files have NOT been fully audited; The check was run in the Step 11 acceptance pass: **PASS**. Switching Jan → Feb → Jan → Feb left exactly one dataset from that upload session, with Feb as the final worksheet. No unintended duplicate records were created.

## Unresolved / to do

- Day 11 watch-out: helmet sends `X-Frame-Options: SAMEORIGIN` and CSP `frame-ancestors 'self'`, which may block an iframe PDF preview from the client origin. FIRST test the chosen preview method (iframe, object or blob URL) with the current headers; only then adjust headers, and only on the report download route.
- Day 12 acceptance: `ComingSoon` must not be imported anywhere in client/src (search "ComingSoon" returns only its own file, then delete the file).
- Day 13 accessibility: HUD token `muted` (#7B8495) has only about 3.7:1 contrast on white and about 3.2:1 on soft blue. Check body-size muted text against WCAG AA and darken where needed, without changing the approved look.
- Day 2: replace the temporary BackendStatusPage with the real app shell.
- Before Day 4: MongoDB Atlas free cluster + connection string. Before Day 9: Gemini API key (Google AI Studio).
- Day 13: review zip-bomb risk for XLSX (inflated size); consider checking ZIP central-directory sizes before parsing.
- Optional CSV follow-up tests (not blocking): delimiter detection matrix (comma, semicolon, tab, pipe; 2-column files; quoted delimiters; leading blank lines; trailing newlines) and PapaParse errors beyond MissingQuotes (check valid quoted fields still pass).
  Step 10: the worksheet re-upload issue (client deletes the superseded dataset).
  Day 12: delete the related records (analysis results, chat messages, reports) at the marked spot in deleteDataset.
  Day 12 acceptance: ComingSoon must not be imported anywhere.
- Optional cleanup: reuse the shared Button, Card and ErrorState components in the upload screen.
- Step 8/10: the upload page re-uploads when another worksheet is chosen (D27), which now creates an extra dataset record and file each time. Plan to approve at Step 8: add DELETE /api/datasets/:id early and have the client delete the superseded dataset when a different worksheet is chosen.
- Day 5-7: use isNumericMeasure(column) for every numeric statistic and chart axis; Day 6 reuses isMissingValue for the missing-value counts.
- Day 6: add per-column missing counts to the preview/analysis using isMissingValue (the preview highlights blank cells only).
- Day 12: delete UI with a confirmation dialog on My Datasets and the preview; a way to discard a mistaken upload.
- Before Day 5 (optional): UX-04 worksheet selector in Dataset Preview, option B in D47.
- Optional cleanup: swap StatePanels for the shared LoadingState/ErrorState, reuse the shared Button in the upload and pagination controls, and update the Topbar comment about a Day 4 search box.
- Day 12 acceptance: ComingSoon is still used by Dashboard, Explorer, Assistant and Reports; it must not be imported anywhere by the end.
- If the D48 timing showed slow rows requests, add a small cache keyed by dataset id and updatedAt.

## Log

### Day 6 – Missing values, duplicates and outliers (COMPLETE, verified 2026-11-30)

- [x] Strategies: MissingValuesStrategy, DuplicateRowsStrategy, OutlierIqrStrategy; registered in createDefaultEngine()
- [x] Client: Statistics / Data Quality / Outliers tabs, Data Quality view, Outliers view, old-analysis re-run notice (tab state in the URL)
- [x] Tests: qualityStrategies.test.js, route tests (quality_issues, outlier_scores, saved Day 5 analysis), tabRules and quality format tests; TEST_NOTES and UML notes updated
- [x] Verified: server 370 pass, client 57 pass, lint clean, build succeeds; 10 browser checks pass
- [x] Fixes after verification: UI-07 (tab-bar scrollbar), UI-08 (missing-value bar alignment); Windows file-name case collision (analysisTabs.js renamed to tabRules.js, D56)
- [x] Commit, PR, merge, tag day-06-complete

### Day 5 – Statistics and the Strategy pattern (COMPLETE)

- [x] Strategy foundation: AnalysisStrategy, StatisticsStrategy, AnalysisEngine, statisticsMath
- [x] AnalysisResult model, analysisService (versions, status transitions), endpoints, error code
- [x] Client: Analysis page with all states
- [x] Automated tests written (sandbox run: new server tests 39 pass, client 41 pass, lint and build clean)
- [x] Student verification: server `npm test`, client `npm test`, lint, build
- [x] Browser checks with sample-data fixtures (see hand-calculated values in sample-data/TEST_NOTES.md)
- [x] Commit, PR, merge, tag day-05-complete

### Day 4 – MongoDB Atlas and Dataset persistence (COMPLETED)

- [x] Step 1: branch day-04-dataset-persistence, PROGRESS.md updated
- [x] Step 2: review existing backend and upload flow; D29-D31 approved
- [x] Step 3: MongoDB Atlas cluster, user, network access, connection string
- [x] Step 4: install Mongoose, database.js, connect in server.js, health shows DB state
- [x] Step 5: Dataset model
- [x] Step 6: fileStorage.js + uploadDir config
- [x] Step 7: persist in upload flow + test updates (D31)
- [x] Step 8: dataset endpoints (list, get, rows, delete)
  - [x] 8a: datasetErrors.js + pagination.js + tests
  - [x] 8b: datasetRows.js (re-parse stored file) + tests
  - [x] 8c: fake model, service methods, tests
  - [x] 8d: controller, routes, fake service, HTTP tests
  - [x] 8e: manual Atlas verification, PROGRESS.md, commit
- [x] Step 9: conservative type inference for the profile
- [x] Step 10: client integration (Continue to dataset, preview page, My Datasets list, active dataset, worksheet switch fix)
  - Verified 2026-11-29: client tests 37 pass, lint clean, build succeeds; server tests 306 pass; 17 browser checks pass; corrections retest (10 checks) pass.
- [x] Step 10 corrections: UI-02, UI-03, UI-06 (D47); UX-04 deferred; BUG-05 closed, no change
- [x] Step 11: real MongoDB persistence tests (D34, D48), restart check, orphan check, repository hygiene, PR, merge, tag day-04-complete
  - Verified 2026-11-29: server 306 pass, test:db 10 pass, client 37 pass, lint and build clean; restart check with fresh CSV and XLSX data and file hashes passed; orphan check clean.

### Day 3 – Upload and validation (COMPLETED)

- [x] Step 1: branch, dependencies (SheetJS source verified), limits config
- [x] Step 2: error codes + Factory Method skeleton (Parser, ParserCreator, column mapping)
- [x] Step 2 corrected after review: label-aware numeric headers (D20), record-based row limit with truncation contract (D21), shared rowUtils, AppError compatibility tests (D22). 55 server tests pass.
- [x] Step 3: CsvParser + CsvParserCreator + tests
- [x] Step 4: XlsxParser + XlsxParserCreator + selector + tests
- [x] Step 5: Multer middleware, upload endpoint, API tests
- [x] Step 6: sample-data fixtures and manual upload tests
- [x] Step 7: Upload page UI (all HUD states, real progress)
- [x] Step 8: UML/pattern notes, PR, merge, tag day-03-complete
      **Verified:** server tests 152 pass, 0 fail; client ESLint clean; client production build succeeds; PR #2 merged to main (438e0fe); tag day-03-complete pushed.

### Day 2 – Application layout – COMPLETE (verified - 2026-11-21)

**Built:** shared UI components (Button, Card, PageHeader, EmptyState, ComingSoon); responsive app shell (Sidebar, Topbar, AppLayout) with mobile drawer, focus trap and focus return, skip link and live API status; full route table with 11 page files; sidebar entry routes (/analysis, /explorer, /assistant) that forward to /datasets/:id/<section> using a stored active dataset ID, otherwise show "No dataset selected"; 404 page; landing page outside the shell (static copy aligned to the nine FRs, no metrics).
**Verified:**

- [x] Sidebar/topbar render; active item highlights correctly for all URL patterns
- [x] Mobile drawer: overlay, Esc, X and nav-click close it; focus moves in and returns to the menu button; resizing to desktop closes it
- [x] API status dot goes red when the backend stops and recovers
- [x] All routes load their own page; /nope and unknown dataset sub-paths show Page Not Found
- [x] Entry routes show No Dataset Selected, and redirect when a dataset ID is stored; Back button does not loop
- [x] Temporary pages removed (TempPage, BackendStatusPage, component preview)
- [x] Landing page desktop and mobile; all links work; Button is inert while loading/disabled
- [x] `npm run lint` clean; `npm run build` succeeds; server tests 6 pass
      **Deviations:** `/explorer` used instead of `/explore` (D11); no topbar search until Day 4 (D12); ComingSoon placeholders are temporary.
      **Known issues / deferred:** see "Unresolved / to do" (active dataset set/clear on Day 4, ComingSoon removal by Day 12, muted-text contrast and page titles on Day 13).
      **Next:** Day 3 – CSV/XLSX upload and validation (Factory Method parsers), branch `day-03-upload`.

### Day 1 – Project foundation – COMPLETE (verified - 2026-11-16)

**Built:** Express API (`GET /api/health`, `GET /api/config`), uniform success/error envelope, helmet + restricted CORS, validated env config, 404 and malformed-JSON handling; React + Vite + Tailwind v4 client with HUD design tokens; Axios service layer, `useAsyncData` hook, LoadingState/ErrorState components, temporary BackendStatusPage showing live API values.
**Verified:**

- [x] Backend starts and prints port, client origin and upload limit
- [x] /api/health, /api/config and the 404 envelope return the expected JSON in the browser
- [x] `npm test` (server): 6 pass, 0 fail
- [x] Client shows live "Backend connected" data from the API
- [x] Stopping the server shows "Backend unavailable"; Retry recovers
- [x] MAX_UPLOAD_MB=8 changed the UI to 8 MB; reverted to 5
- [x] CORS: allowed origin gets the header, other origin does not (CORS is not authentication – D8)
- [x] `npm run lint` (client) clean
- [x] Commits pushed to the student's private GitHub repo with own identity; no `.env` or `node_modules` committed
      **Versions recorded:** Node 24.14.0, npm 11.9.0, Express 5.3.0, cors 2.8.6, helmet 8.3.0, dotenv 18.0.10, supertest 7.3.2, Vite 8.3.8.
      **Deviations:** dotenv loaded with `quiet: true`; `node --watch` used instead of nodemon; `.env` is not watched, so restart the server after editing it.
      **Known issues:** none open for Day 1.
      **Next:** Day 2 – UI shell and route skeletons (branch `day-02-ui-shell`).
