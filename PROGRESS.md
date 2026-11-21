# DataLens – PROGRESS

**Current stage:** Day 2 complete and verified by student (2026-11-21). Day 3 not started.

## Day tracker

| Day | Focus                                                  | Status                         |
| --- | ------------------------------------------------------ | ------------------------------ |
| 1   | Repo, React/Vite/Tailwind, Express, CORS, health check | Complete (verified 2026-11-16) |
| 2   | UI shell + route skeletons                             | Complete (verified 2026-11-21) |
| 3   | Upload + validation (Factory Method parsers)           | Not started                    |
| 4   | MongoDB Atlas, Dataset model, preview/profiling        | Not started                    |
| 5   | Statistics (Strategy pattern begins)                   | Not started                    |
| 6   | Missing/duplicates/outliers                            | Not started                    |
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

## Unresolved / to do

- Day 11 watch-out: helmet sends `X-Frame-Options: SAMEORIGIN` and CSP `frame-ancestors 'self'`, which may block an iframe PDF preview from the client origin. FIRST test the chosen preview method (iframe, object or blob URL) with the current headers; only then adjust headers, and only on the report download route.
- Day 12 acceptance: `ComingSoon` must not be imported anywhere in client/src (search "ComingSoon" returns only its own file, then delete the file).
- Day 4: set the active dataset ID when a real dataset opens (`utils/activeDataset.js` needs set/clear functions), clear it if the dataset no longer exists, and make the entry routes' "My Datasets" button lead to a real dataset list.
- Day 13 accessibility: HUD token `muted` (#7B8495) has only about 3.7:1 contrast on white and about 3.2:1 on soft blue. Check body-size muted text against WCAG AA and darken where needed, without changing the approved look.

- Day 2: replace the temporary BackendStatusPage with the real app shell.
- Before Day 4: MongoDB Atlas free cluster + connection string. Before Day 9: Gemini API key (Google AI Studio).
- Still needed from student: assignment brief, rubric and deadline (if available).

- Ask student for any assignment brief, rubric and deadline.

## Log

### Day 2 – Application layout – COMPLETE (verified - 2026-11-21)

**Built:** shared UI components (Button, Card, PageHeader, EmptyState, ComingSoon); responsive app shell (Sidebar, Topbar, AppLayout) with mobile drawer, focus trap and focus return, skip link and live API status; full route table with 11 page files; sidebar entry routes (/analysis, /explorer, /assistant) that forward to /datasets/:id/<section> using a stored active dataset ID, otherwise show "No dataset selected"; 404 page; landing page outside the shell (static copy aligned to the nine FRs, no metrics).
**Verified by student:**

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

### Day 1 – Project foundation – COMPLETE (verified by student 2026-11-16)

**Built:** Express API (`GET /api/health`, `GET /api/config`), uniform success/error envelope, helmet + restricted CORS, validated env config, 404 and malformed-JSON handling; React + Vite + Tailwind v4 client with HUD design tokens; Axios service layer, `useAsyncData` hook, LoadingState/ErrorState components, temporary BackendStatusPage showing live API values.
**Verified by student:**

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
