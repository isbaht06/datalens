# DataLens – PROGRESS

**Current stage:** Day 1 – Project foundation (IN PROGRESS – not verified by student)
Rule: a day is marked complete only after the student has run and verified it.

## Day tracker

| Day | Focus                                                  | Status      |
| --- | ------------------------------------------------------ | ----------- |
| 1   | Repo, React/Vite/Tailwind, Express, CORS, health check | In progress |
| 2   | UI shell + route skeletons                             | Not started |
| 3   | Upload + validation (Factory Method parsers)           | Not started |
| 4   | MongoDB Atlas, Dataset model, preview/profiling        | Not started |
| 5   | Statistics (Strategy pattern begins)                   | Not started |
| 6   | Missing/duplicates/outliers                            | Not started |
| 7   | Patterns/trends/charts (+ chart download)              | Not started |
| 8   | Data Explorer                                          | Not started |
| 9   | Gemini backend                                         | Not started |
| 10  | Assistant UI + chat persistence                        | Not started |
| 11  | PDF reports (Decorator pattern)                        | Not started |
| 12  | History, deletion, activity                            | Not started |
| 13  | E2E testing, security, UML update                      | Not started |
| 14  | Docs, demo, viva notes                                 | Not started |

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

- Ask student for any assignment brief, rubric and deadline.

## Log

(Day 1 entry is added after the student verifies backend, frontend, tests and the Git commit.)
