# Security review (Day 13)

Scope: the existing DataLens design (course demo, no login by design, decision D8). No authentication,
authorization or new security dependency was added. Every protection below is covered by
`server/tests/day13Security.test.js` or `server/tests/zipGuard.test.js` unless noted.

## Checks performed

| Area | Result |
| --- | --- |
| Upload extension and MIME | Extension allow-list (`.csv`, `.xlsx`) checked before the file is read (415). MIME type is ignored; real content decides (ZIP/PDF/text renamed to .csv/.xlsx give 422 `INVALID_CONTENT`). A valid CSV sent with a wrong MIME type is accepted, by design |
| Malformed, empty, headerless files | `EMPTY_FILE`, `NO_RECORDS`, `NO_HEADERS`, `INVALID_CONTENT`; nothing written to disk or database |
| Size and dataset limits | 5 MB (Multer, 413), 100,000 rows, 200 columns (`TOO_MANY_COLUMNS`), one file only, wrong field name refused |
| Path traversal, unsafe file names | Stored name is only `<24-hex id>.csv|xlsx`, re-checked on every call; PDF name only `<id>.pdf`. The user's file name and report title are display text only. Tests upload names such as `../../evil.csv`, `..\..\evil.csv`, CR/LF header injection and 400-character names |
| Ids | Dataset, report and conversation ids must be 24 hex characters; invalid ids give 400 before any database call (tested with the database down) |
| Missing or deleted records | 404 with stable codes for datasets, reports, conversations; deleted items are gone from every route |
| Pagination and query values | Invalid, repeated and out-of-range `page`/`limit` are rejected (not clamped); Explorer `search`/`filters`/`sort` and chart parameters are validated (size, shape, columns, types); `__proto__` in a filter is rejected |
| Report and AI input | Body shape, sections, titles (cleaned), chart count and chart requests validated; AI message 1 to 1000 characters, non-text rejected, conversation id validated |
| Error responses | Always `{success:false,error:{code,message}}`; no stack, path, driver error or key in any tested response; unexpected errors are generic 500 and logged on the server only |
| Headers and CORS | Helmet headers present, no `X-Powered-By`; CORS allows only `CLIENT_ORIGIN` and only GET, POST, DELETE, OPTIONS (spoofed and look-alike origins get no CORS headers) |
| Secrets | `GEMINI_API_KEY` is read only on the server; no client file references it or `@google/genai`; `/api/config` and `/api/health` expose no secret or path; `.env` is gitignored |
| Deletion safety | Deleting a dataset removes only the file named from its own `_id` and its own related records; unrelated files in the upload folder survive; a file that cannot be removed keeps the record and a retry succeeds |
| Failure cleanup | Database down: upload leaves no file, delete/analyze/report/chat/activity give 503 and change nothing; a failed AI request stores no half conversation |

## Fixes made

1. **Reports list ignored a repeated `datasetId`.** `GET /api/reports?datasetId=a&datasetId=b` (Express gives an array)
   was treated as "no filter" and returned every report. It is now rejected with `INVALID_DATASET_ID` (400), consistent
   with how every other malformed query value is handled (D38). Files: `server/src/controllers/reportController.js`.
   Regression test: `day13Security.test.js`.
2. **ZIP bomb protection for `.xlsx`** (the known Day 13 item from D19). The 5 MB limit only bounds the compressed
   size. `server/src/services/parsing/zipGuard.js` now reads the ZIP central directory (nothing is decompressed) and refuses
   a workbook declaring more than 150 MB uncompressed, more than 5,000 entries, or ZIP64 markers, as `INVALID_CONTENT`
   (422). It is called from `XlsxParser.verifyContent`. An unreadable directory is left to SheetJS, so valid files are
   never rejected by mistake. Tests: `zipGuard.test.js`.

## Remaining limitations (accepted for the course scope)

| Limitation | Affects FR? |
| --- | --- |
| **No authentication.** Anyone who can reach the server can read, create and delete data (D8). CORS is a browser rule, not access control | No |
| Declared ZIP sizes can be falsified by a crafted archive; the guard stops honest-but-huge and standard bomb files, not every adversarial archive. SheetJS still reads only the first worksheet and a bounded number of rows | No |
| Display file names may contain control characters or be up to the multipart limit; the saved copy is trimmed to 255 characters, but the upload response echoes the name as sent. They are JSON-escaped and React escapes them on screen; they are never used in a path or header | No |
| Dataset text is untrusted and is sent to Gemini inside a labelled, escaped block with instructions not to obey it (D78). Prompt injection resistance is a mitigation, not a guarantee | No (FR-08 answers are grounded, but wording comes from the model) |
| Local-disk storage for uploads and PDFs; cloud hosting needs durable object storage | No |
| No rate limiting or request throttling; AI requests can use the free Gemini quota (`AI_RATE_LIMITED` is handled) | No |
| Report generation can leave a record at `generating` after a server crash; it can be deleted from the UI (D92) | No |
| The default Express query parser treats bracket forms such as `page[a]=1` as unknown keys and ignores them (D38); harmless | No |
| HTTPS is not terminated by the app (Helmet's HSTS header only matters behind HTTPS) | No |
