# Day 13 test report

## What was added

| File | Tests | Covers |
| --- | --- | --- |
| `server/tests/day13Workflows.test.js` | 10 | Workflows A to E (below) through the real routes, services, parsers, analysis strategies, PDF composer and file storage |
| `server/tests/day13Security.test.js` | 26 | Upload validation, ids, pagination/query validation, report and AI request validation, safe errors, headers, CORS, secrets, deletion safety, database outage |
| `server/tests/zipGuard.test.js` | 6 | The new ZIP-size guard for `.xlsx` (unit and through the upload route) |

Only MongoDB (in-memory fakes) and Gemini (scripted fake client, tests only) are replaced, as in all earlier
tests (D31). The wiring is the same as `app.js`, including `buildDatasetCleanups`.

## Workflow coverage

| Workflow | Verified by |
| --- | --- |
| A Dataset lifecycle | Upload CSV, persisted metadata and column types, rows paging, Explorer filter, chart counts equal the real 12 rows, all 7 analysis results saved, delete removes file, analysis, conversations and reports of that dataset while a second dataset, its file, PDF and analysis stay intact |
| B Excel | Default and explicit worksheet, `sheetNames`, native numeric values, type inference, unknown worksheet refused with nothing stored, worksheet replacement order (D46: old dataset deleted only after the new upload succeeded, failed switch keeps the old one), missing cells (5) and duplicates (2) match `TEST_NOTES.md` |
| C Analysis and reports | Report refused before analysis (404 `ANALYSIS_NOT_FOUND`, no record, no file), generate with chart, status, analysis version, real `%PDF-` bytes whose length equals the stored size, attachment and inline headers, history newest first, delete removes record and PDF only, version 2 analysis is used by the next report |
| D AI assistant | Dataset-scoped conversations, follow-up prompt carries labelled history, persistence and retrieval, another dataset gets 404 for the conversation, dataset delete removes only its own conversations and messages, no key (503), not analyzed (409), invalid input (400), rate limit (429), timeout (504), unexpected provider error never leaks its text, failed requests store nothing |
| E Dashboard and activity | Counts and recent datasets from stored records (newest first), activity has exactly the real events (3 uploads, 1 analysis, 1 report), newest first, deleting a dataset removes its counts and events |

## Regression check that the fix test is real

The test "the reports list rejects a repeated datasetId" was run with the fix reverted: it failed (25 pass, 1 fail),
then passed again with the fix restored.

## Results in the delivery sandbox

| Check | Result |
| --- | --- |
| Server `npm test` | **730 tests, 730 pass, 0 fail** (688 Day 12 + 42 new) |
| Client `npm test` | **146 tests, 146 pass** (no client code changed) |
| Client `npm run lint` | clean |
| Client `npm run build` | succeeds |
| Mermaid diagrams | all 5 files parsed by `mermaid.parse` (syntax checked, not rendered to images) |

Sandbox caveat: the sandbox cannot reach `cdn.sheetjs.com`, so it ran SheetJS 0.18.5 from npm with a
`node_modules`-only ESM export shim (not part of the project). The XLSX tests therefore ran against 0.18.5,
not the pinned 0.20.3. Your machine uses 0.20.3, so please treat your own `npm test` as the authority for XLSX.

## NOT RUN (need your environment)

- `npm run test:db` (needs Atlas credentials, 17 tests expected). No real-database test was added for Day 13.
- Any real Gemini request (`npm run smoke:gemini`), the real browser checklist, Firefox/Safari/Edge matrix.
- The inline PDF viewer and PNG export in real browsers.

## Commands to run locally (Windows CMD)

```
cd C:\dev\datalens\server
npm test
npm run test:db
cd ..\client
npm test
npm run lint
npm run build
```
Expected: server 730 pass (if you apply the ZIP over the Day 12 tree), `test:db` 17 pass, client 146 pass, lint clean, build succeeds.

## Limitations

- The fakes do not enforce every Mongoose rule (for example `maxlength`); real persistence is covered by `npm run test:db` only.
- The report/AI paths use a scripted Gemini fake; real answers are checked by `npm run smoke:gemini`.
- No load or timing test was added; D71 benchmarks stand.
