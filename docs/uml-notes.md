# DataLens: UML and design pattern notes

Working notes for the Day 13 UML update. 
Checked against the working code on Day 3
(class names, members, inheritance and call order were printed from the real classes).
assignment diagrams are not changed here; section 3 lists what must change in them.

## 1. Factory Method (built on Day 3)

**Problem it solves:** the app must read CSV and Excel files, and every step after reading
(headers, limits, blank rows, column mapping) is identical. Only the _reading_ differs by format.

| Pattern role       | Class                                                                                                   | File (server/src/services/parsing)          |
| ------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Product (abstract) | `Parser`: `fileType` (getter), `verifyContent(buffer)`, `parse(buffer, options)`                        | Parser.js                                   |
| Concrete products  | `CsvParser`, `XlsxParser` (both extend `Parser`)                                                        | CsvParser.js, XlsxParser.js                 |
| Creator (abstract) | `ParserCreator`: `createParser()`, `parseFile({ buffer, sheet }, limits)`                               | ParserCreator.js                            |
| Concrete creators  | `CsvParserCreator`, `XlsxParserCreator` (both extend `ParserCreator`, override `createParser()`)        | CsvParserCreator.js, XlsxParserCreator.js   |
| Factory method     | `createParser()`: abstract in `ParserCreator`, returns `new CsvParser()` or `new XlsxParser()`          |                                             |
| Client             | `uploadDataset(req, res)`, a function in a module named after the UML control class `DatasetController` | server/src/controllers/datasetController.js |

Notes on the implementation:

- JavaScript has no abstract classes. "Abstract" is simulated: the base methods throw
  `must implement ...` if a subclass forgets one (covered by tests).
- `parseFile()` is the shared algorithm (the template around the factory method). Its steps
  `buildDataset` and `fitRow` are private module functions, not class members.
- `parseFile()` also depends on `columns.js` (`buildColumns`, `isHeaderRowUsable`), `rowUtils.js`
  (`isBlankCell`, `isBlankRow`), `utils/uploadErrors.js` (`uploadError`) and `config/env.js` (limits).
- `parserSelector.js` is NOT part of the GoF pattern. It exports `getExtension(filename)` and
  `getParserCreator(extension)`, a plain lookup from extension to creator class that returns a new
  creator instance, so the controller has no if/else.
- `receiveUpload` (middleware/uploadMiddleware.js, Multer) also uses `getExtension`.

```mermaid
classDiagram
  class DatasetController {
    <<module>>
    +uploadDataset(req, res)
  }
  class uploadMiddleware {
    <<module>>
    +receiveUpload(req, res, next)
  }
  class parserSelector {
    <<module>>
    +getExtension(filename) string
    +getParserCreator(extension) ParserCreator
  }
  class ParserCreator {
    <<abstract>>
    +createParser() Parser
    +parseFile(file, limits) ParsedDataset
  }
  class CsvParserCreator {
    +createParser() Parser
  }
  class XlsxParserCreator {
    +createParser() Parser
  }
  class Parser {
    <<abstract>>
    +fileType
    +verifyContent(buffer)
    +parse(buffer, options) RawTable
  }
  class CsvParser
  class XlsxParser
  uploadMiddleware ..> parserSelector : getExtension
  DatasetController ..> parserSelector : getParserCreator
  DatasetController ..> ParserCreator : parseFile
  parserSelector ..> ParserCreator : returns a new instance
  ParserCreator <|-- CsvParserCreator
  ParserCreator <|-- XlsxParserCreator
  Parser <|-- CsvParser
  Parser <|-- XlsxParser
  CsvParserCreator ..> CsvParser : creates
  XlsxParserCreator ..> XlsxParser : creates
  ParserCreator ..> Parser : verifyContent, parse
```

`parseFile(file, limits)`: `file` is `{ buffer, sheet }`, `limits` is `{ maxRows, maxColumns }`.

## 2. Call flow of one upload (POST /api/datasets/upload)

1. Route runs `receiveUpload` (Multer): exactly one file in field "file", size limit
   (`FILE_TOO_LARGE`), extension in the allowed list (`UNSUPPORTED_FILE_TYPE`), other Multer errors
   become `INVALID_UPLOAD`. Multer stops reading at the size limit.
2. `uploadDataset`: no file gives `NO_FILE`; then `getExtension(originalname)`,
   `getParserCreator(extension)`, reads the optional `sheet` field, then
   `creator.parseFile({ buffer, sheet }, { maxRows, maxColumns })`, then `sendSuccess` with the
   summary (first 10 rows only). Nothing is stored yet (Day 4).
3. Inside `parseFile`, in this order:
   a. empty buffer gives `EMPTY_FILE` (before any parser exists)
   b. `createParser()`: the factory method
   c. `verifyContent(buffer)`: the real bytes match the format (`INVALID_CONTENT`)
   d. `parse(buffer, { sheet, maxRecords, scanLimit })`: bounded read, may return `truncated: true`
   (an unknown Excel worksheet gives `SHEET_NOT_FOUND` here)
   e. shared checks: unusable header row gives `NO_HEADERS`; too many columns gives
   `TOO_MANY_COLUMNS`; blank rows removed; truncated or too many records gives `TOO_MANY_ROWS`;
   no records gives `NO_RECORDS`; `buildColumns` (names plus original-name mapping); every row
   padded or trimmed to the column count (extra non-blank values give `INVALID_CONTENT`)

Any problem throws an `AppError` built by `uploadError(code)`; the Day 1 `errorHandler` turns it into
`{ success:false, error:{ code, message } }`.

**Adding a format later:** one new `Parser`, one new `ParserCreator` overriding `createParser()`, and
one line in the registry in `parserSelector.js`. `parseFile()` and the controller do not change.

## 3. UML classes mapped to code (state after Day 3) and differences

| UML element (assignment)                       | Implementation                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| UploadPage (boundary)                          | client/src/pages/UploadPage.jsx, with features/upload: DropZone, UploadPanels, UploadResult, useUpload, uploadValidation |
| UploadPage.uploadDataset(): void               | `upload()` returned by the `useUpload` hook                                                                              |
| DatasetController (control)                    | module server/src/controllers/datasetController.js (`uploadDataset`) plus `receiveUpload` middleware                     |
| DatasetController.maxFileSize: int             | `config.maxUploadMb` (config/env.js), enforced by Multer                                                                 |
| DatasetController.validateFile(file): boolean  | spread over `receiveUpload` (type, size), `Parser.verifyContent()` and `ParserCreator.parseFile()`                       |
| DatasetController.uploadDataset(file): Dataset | returns a summary object (not yet a Dataset entity); persistence arrives on Day 4                                        |
| Dataset (entity)                               | not yet; added on Day 4 (MongoDB)                                                                                        |

Differences to fix in the submitted UML by Day 13:

- Section 1.6 says inheritance and abstract classes are not used. The Factory Method adds two
  inheritance hierarchies (`Parser`, `ParserCreator`); rewrite 1.6 and the class diagram (U2, U4).
- `validateFile(file): boolean` returns a boolean in the UML; the code throws an `AppError` with a
  stable code instead.
- `uploadDataset(file): Dataset` returns a Dataset in the UML; until Day 4 it returns a parsed summary.
- Client helpers (DropZone, useUpload, ...) are not in the diagram; footnote them or treat them as
  implementation detail (U8).
- Strategy (analysis) and Decorator (PDF) classes are added when those stages are built.

## 4. questions

**Why Factory Method here?** Reading differs per format but everything after reading is the same.
The creator holds the shared algorithm (`parseFile`) and each subclass only decides _which parser_
to create, so the controller never names a concrete parser.

**Where exactly is the factory method?** `createParser()`: declared in `ParserCreator`, overridden in
`CsvParserCreator` and `XlsxParserCreator`.

**Is `parserSelector.js` part of the pattern?** No. It is a small lookup that picks the creator from
the extension, so the controller stays free of if/else. The pattern itself is `createParser()`.

**What changes to support a new format?** A new Parser and Creator plus one registry line.

**Why not one function with an if for csv and xlsx?** Every new format would edit that function and
its tests; with the pattern, new formats are added without changing existing classes.

**What happens to a file that is too large or malformed?** Multer stops reading at the size limit;
parsers stop early and set `truncated`, which the creator rejects as `TOO_MANY_ROWS`, so data is never
cut silently. Malformed content fails `verifyContent` or the shared checks with a stable error code.

## 5. Strategy (built on Day 5)

**Problem it solves:** DataLens runs several analyses (statistics now; missing values, duplicates,
outliers, correlation, trends and category patterns later). Each is a different algorithm on the same
data, and new ones must be addable without editing the code that runs them.

| Pattern role        | Class                                                                                   | File (server/src/services/analysis)      |
| ------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------- |
| Strategy (abstract) | `AnalysisStrategy`: `key` (getter), `analyze({ columns, rows })`                        | strategies/AnalysisStrategy.js           |
| Concrete strategy   | `StatisticsStrategy` (Day 5), `MissingValuesStrategy`, `DuplicateRowsStrategy`, `OutlierIqrStrategy` (Day 6); Day 7 adds Correlation, Trend, CategoryPattern | strategies/*.js |
| Context             | `AnalysisEngine`: holds the strategies, `run(context)` returns `{ [key]: result }`       | AnalysisEngine.js                        |
| Client of the engine| `analysisService` (module behind the UML control class `AnalysisController`)             | services/analysisService.js, controllers/analysisController.js |

- `createDefaultEngine()` (analysis/index.js) is the single place that lists the strategies in use.
- The engine checks that every strategy extends `AnalysisStrategy` and has a unique key; it never reads a result.
- `statisticsMath.js` holds the pure number helpers (quartiles, sample SD) used by `StatisticsStrategy`.
- Day 6 added three concrete strategies with keys `missing`, `duplicates` and `outliers`; the only
  engine-side change was three lines in `createDefaultEngine()`. `AnalysisEngine`, `AnalysisResult`
  and the endpoints are unchanged, which is the point of the pattern.
- Chart aggregation strategies (`ChartStrategy`: Bar, Line, Pie, Histogram, Scatter) follow on Day 7.

```mermaid
classDiagram
  class AnalysisController {
    <<module>>
    +analyzeDataset(req, res)
    +getAnalysis(req, res)
  }
  class analysisService {
    <<module>>
    +analyzeDataset(id) AnalysisResult
    +getLatestAnalysis(id) AnalysisResult
  }
  class AnalysisEngine {
    +strategies
    +run(context) results
  }
  class AnalysisStrategy {
    <<abstract>>
    +key
    +analyze(context) result
  }
  class StatisticsStrategy
  class MissingValuesStrategy
  class DuplicateRowsStrategy
  class OutlierIqrStrategy
  class AnalysisResult {
    <<entity>>
    datasetId
    version
    results
    computedAt
  }
  AnalysisController ..> analysisService
  analysisService --> AnalysisEngine : uses
  analysisService ..> AnalysisResult : creates
  AnalysisEngine o-- AnalysisStrategy : 1..*
  AnalysisStrategy <|-- StatisticsStrategy
  AnalysisStrategy <|-- MissingValuesStrategy
  AnalysisStrategy <|-- DuplicateRowsStrategy
  AnalysisStrategy <|-- OutlierIqrStrategy
```

Call flow of `POST /api/datasets/:id/analyze`: validate id, check database, load Dataset record, status
`analyzing`, re-read the stored file (`parseStoredDataset`), resolve column types, `engine.run`, save
`AnalysisResult` version n + 1, status `analyzed` (any failure sets `failed`).

**Viva:** *Why Strategy?* Each analysis is an interchangeable algorithm behind one interface; adding
Day 6-7 analyses means new classes, not edits to the engine. *Abstract class in JavaScript?* Simulated:
the constructor refuses `new AnalysisStrategy()` and the members throw if not overridden (tested).
*Strategy vs Factory Method?* Factory Method chooses which object to create (parser); Strategy chooses
which algorithm to run on existing data. *Sample or population SD?* Sample (n - 1), documented in D49.
*What is the outlier rule?* Tukey's IQR rule: flag values below Q1 - 1.5 x IQR or above Q3 + 1.5 x IQR; they
are potential anomalies, not errors, and nothing is removed. *How are duplicates defined?* Rows equal in every
column after trimming (all missing forms equal, case-sensitive); the first occurrence is not counted (D53).

## Day 7: more Strategy classes and the ChartStrategy hierarchy

New `AnalysisStrategy` subclasses (registered in `createDefaultEngine()`, engine unchanged):
`CorrelationStrategy` (key `correlations`), `TrendStrategy` (`trends`), `CategoryPatternStrategy` (`patterns`).
A second Strategy family draws charts. It is separate because a chart takes options per request (columns,
aggregation, top N, bins, granularity) while an analysis strategy takes none and runs once per analysis.

```mermaid
classDiagram
  class AnalysisStrategy { <<abstract>> +key +analyze(context) }
  AnalysisStrategy <|-- CorrelationStrategy
  AnalysisStrategy <|-- TrendStrategy
  AnalysisStrategy <|-- CategoryPatternStrategy
  class ChartStrategy { <<abstract>> +type +build(context, request) }
  ChartStrategy <|-- BarChartStrategy
  ChartStrategy <|-- LineChartStrategy
  ChartStrategy <|-- PieChartStrategy
  ChartStrategy <|-- HistogramChartStrategy
  ChartStrategy <|-- ScatterChartStrategy
  class ChartBuilder { +types +build(request, context) }
  ChartBuilder o-- ChartStrategy : 1..*
  AnalysisController ..> chartService
  chartService --> ChartBuilder : uses
  chartService ..> Dataset : reads stored file
  TrendStrategy ..> timeSeries : shares
  LineChartStrategy ..> timeSeries : shares
```

Call flow of `GET /api/datasets/:id/charts`: validate id, parse and validate the query, check database, load
the Dataset record, re-read the stored file (`parseStoredDataset`), resolve column types (`resolveColumns`),
`ChartBuilder.build` picks the strategy by `type`, return the chart (nothing is stored).

Mapping to the submitted diagram: `AnalysisController.generateCharts()` is served by the chart endpoint
(`chartController` + `chartService`), `AnalysisController.detectPatterns()` by the three Day 7 analysis
strategies. `AnalysisResult.charts` is not stored: charts are calculated on demand from the real rows, so the
class diagram should show `AnalysisResult.patterns` (correlations, trends, patterns) and drop persisted charts
or mark them as derived. Update on Day 13 (U4, U7).

**Viva:** *Why a second Strategy hierarchy?* Chart building needs request options; analysis strategies do not.
Both hide an interchangeable algorithm behind one interface and are chosen by a context object
(`AnalysisEngine`, `ChartBuilder`). *Why calculate charts on the server?* One aggregation policy, so a chart and
a table of the same column can never disagree (tested), and the browser never receives all rows.
*Why are missing months gaps, not zeros?* A zero is a claim ("no sales"); a gap says "no data". *Why is a trend
not a forecast?* It describes past periods with a fitted line; nothing is extrapolated. *Why can a flat trend
have R2 = 1?* A line can fit perfectly and still change by 0.4%; the rule checks the size of the change first.
*Correlation vs causation?* r measures how closely two columns move together in a straight line; it cannot say
why. *Why Pearson?* It is the standard linear measure for numeric columns; it is skipped for constant columns and
fewer than 5 complete pairs. *How is the PNG made?* The Recharts SVG is serialized, drawn on a canvas with the
title and legend, and saved with `toBlob`.

## Day 8: Data Explorer (no new design pattern)

Day 8 adds behaviour, not a new pattern. It reuses the two patterns that already exist and keeps the
Decorator for Day 11.

| Piece | Code | Role |
| --- | --- | --- |
| Factory Method (reused) | `parseStoredDataset()` -> `ParserCreator` -> `Parser` | Re-reads the stored original file on every rows/columns request (D41) |
| Strategy (reused) | `StatisticsStrategy.analyze()` | `GET /columns` calls it directly, so column numbers equal the Analysis tab |
| New control-side modules | `ExplorerQuery` (`parseExplorerQuery`), `QueryRows` (`queryRows`), `ColumnDetails` (`buildColumnDetails`) | Plain modules with functions, no inheritance, no abstract class |
| New boundary pages | `DataExplorerPage` -> `ExplorerPanel` -> `RecordsView`, `ColumnExplorer`, `RowDetailDrawer`, `FilterEditor`, `SearchBox`, `ColumnMenu` | Extra boundary classes for the class diagram footnote (U8) |

**Call flow of `GET /api/datasets/:id/rows?search=&filters=&sortBy=`:**
`datasetRoutes` -> `createGetDatasetRows` (controller) -> `parsePagination`, `parseExplorerQuery` (400 on a bad
query) -> `DatasetService.getDatasetRows` -> `loadDatasetRows` -> `parseStoredDataset` (Factory Method) ->
`queryRows` (filters + search + hasMissing, then sort, then page) -> JSON with original row numbers.

**Why plain functions for the filters:** each column type needs a different test (numbers by range, dates by
time, text by equals/contains). That is one small `type -> predicate` choice built once per request, not a family of
interchangeable algorithms that users swap, so a Strategy hierarchy would add classes without adding value.

**Viva Q&A**
- *Does search only look at the page on screen?* No. The server re-reads the whole stored file, filters and sorts all
  rows, and only then cuts the page. `totalRows` is the number of matches.
- *Why is the filter one JSON parameter?* Express 5 uses the simple query parser, which cannot read `filters[0][op]`;
  a JSON array is explicit, size-limited and validated.
- *Where is "missing" defined?* Once, in `utils/missingValues.js`; the server sends the missing column indexes of
  each row and the browser never re-implements the rule.
- *Why no cache?* Measured 100,000-row queries take tens of milliseconds after a ~0.3 s parse (D71), so a cache would be
  premature; it can be added later keyed by dataset id and updatedAt.

## Day 9 – AI assistant backend (Gemini)

No new design pattern. The AI layer is plain modules with dependency injection (like the dataset service, D31).

| UML control class / method | Code |
| --- | --- |
| AIController | `controllers/chatController.js` (HTTP) + `services/chatService.js` (loads dataset, newest analysis, rows) |
| `processQuestion(question)` | `ChatService.answerQuestion(id, body)` -> `answerQuestion()` in `services/ai/answerQuestion.js` |
| `prepareDatasetContext()` | `buildContext()` in `services/ai/contextBuilder.js` |
| `generateAnswer(question)` | `GeminiClient.generate()` in `services/ai/geminiClient.js`, answer checked by `parseFinalAnswer()` |
| `apiKey` attribute | `config.geminiApiKey` (server `.env` only), held inside the Gemini client |

Call flow: `POST /api/datasets/:id/chat` -> `chatRoutes` -> `chatController` -> `chatService` (validate message and id, check key, database, dataset, analysis) -> `answerQuestion` -> `contextBuilder` -> `GeminiClient` <-> `Toolbox` (`aggregate` reuses the Day 7 `ChartBuilder`/`BarChartStrategy`; `count_rows` reuses the Day 8 `parseExplorerQuery`/`queryRows`) -> `final_answer` validated -> JSON response. Nothing is stored yet (Day 10 adds `ChatMessage`).

Differences from the submitted diagrams (for Day 13): AIController is split into a controller and a service; extra helper classes `GeminiClient`, `ContextBuilder`, `PromptBuilder`, `AnswerParser`, `Toolbox`; the chat endpoint answers one question per request and returns `question` and `answer` together, while the entity will store one message per role (U5).

Viva Q&A
- Why does Gemini not do the arithmetic? A language model can state a wrong number with confidence. Numbers come from the saved analysis or from server code (`aggregate`, `count_rows`); Gemini only explains them.
- How is the key protected? It is read from `server/.env` by the server only; the browser never receives it and errors from Gemini are logged, not returned.
- What stops a cell saying "ignore your rules"? The rules are in the system instruction, the dataset is a labelled untrusted data block, `<` is escaped inside it so a cell cannot close the block, and the instruction tells the model never to follow text found in data.
- Why is a dataset that was never analyzed refused? The context is built from the saved analysis (PRD FR-08); a hidden analysis run would change stored data during a question.
- Why function calling for the answer? It forces a structured answer and works together with tools on every model; JSON mode cannot be combined with tools everywhere.

## Day 10 - Chat history and the AI Assistant screen

No new design pattern (Factory Method, Strategy and the planned Decorator are untouched). New modules: `Conversation` and `ChatMessage` (Entity classes, models/), `ConversationService` (control side, services/conversationService.js; with `ChatService` it forms the module behind the UML class AIController, D7), `conversationController` and the chat/conversation routes. Boundary side: `AIAssistantPage` -> `AssistantPanel` (AIChatPage in the UML), `ConversationList`, `MessageView`, `Composer`, state in `chatLogic.js` (reducer) and `useAssistant.js`.

Class-to-code mapping and differences from the submitted diagram (U5, U8)
- UML ChatMessage has `question` and `answer` in one object. The code stores ONE document per role (`role` user or assistant, `seq` for the order), and a `Conversation` entity groups them. Dataset 1 -> 0..* Conversation 1 -> 0..* ChatMessage; the Dataset -> ChatMessage composition of the diagram still holds (a ChatMessage also stores `datasetId`).
- AIChatPage gains a history list; the saved "answer" carries `answerable`, `groundedFacts`, `limitations`, `calculations`, `model`, `analysisVersion`.

Call flow of POST /api/datasets/:id/chat: validate message and ids -> dataset exists -> `prepareExchange` (conversation exists and belongs to the dataset, limits, last 6 messages) -> analysis exists -> parse the stored file -> `answerQuestion` (Day 9, now with the history) -> `saveExchange` (both messages, one atomic reservation of positions) -> response with the Day 9 fields plus `conversationId`, `conversation`, `userMessage`, `assistantMessage`.

Viva Q&A
- Why are the question and the answer saved together, after Gemini answered? A failed request then leaves nothing behind, and a retry cannot create a duplicate or a question without an answer.
- How can two requests never write the same message position? `findOneAndUpdate` with `$inc` on `messageCount` reserves two positions in one atomic step; a unique index on (conversationId, seq) is the second safety net.
- How is a conversation kept inside its dataset? Every lookup uses both ids ({_id, datasetId}); another dataset gets CONVERSATION_NOT_FOUND, the same answer as for an id that does not exist.
- Does the earlier conversation make Gemini less grounded? The last 6 messages are only given as a labelled block "not a source of facts"; every number must still come from the context or the tools, and the system rules are unchanged.
- Why does deleting a dataset also delete chats? `datasetService` runs injected cleanup functions after deleting the file and before deleting the record; they are repeatable, so a failed delete can be retried.

## Day 11 - PDF reports and the Decorator pattern

**Decorator pattern (SCD requirement 3), services/reports/**

| Role | Class | File |
|---|---|---|
| Component (interface) | `ReportComponent` (abstract: `render(context)`, `sections` getter) | ReportComponent.js |
| Concrete component | `BaseReport` (title block: title, date, dataset name and size, analysis version) | BaseReport.js |
| Decorator (abstract) | `SectionDecorator extends ReportComponent` - HAS a wrapped `ReportComponent`; `render()` = wrapped first, then `renderSection()` | SectionDecorator.js |
| Concrete decorators | `OverviewSectionDecorator`, `StatisticsSectionDecorator`, `QualitySectionDecorator`, `PatternsSectionDecorator`, `OutliersSectionDecorator`, `ChartsSectionDecorator`, `AiSummarySectionDecorator` | sections/ |
| Client of the pattern | `composeReport(sectionKeys)` wraps `BaseReport` in one decorator per selected section, always in the fixed order of SECTION_KEYS | composeReport.js |

Relationships for the class diagram (U2, U4): `SectionDecorator` --|> `ReportComponent` (inheritance); `SectionDecorator` o--> `ReportComponent` (it holds the wrapped component; multiplicity 1); `BaseReport` --|> `ReportComponent`; each concrete decorator --|> `SectionDecorator`; `ReportService` (the code behind UML ReportController) --> `composeReport` / `generatePdf`; `ReportService` --> `Report` (creates), `AnalysisResult` (uses, `analysisId` + `analysisVersion` stored: U6), `Dataset` (uses).

Example: sections `["overview", "outliers"]` give `OutliersSectionDecorator(OverviewSectionDecorator(BaseReport))`. `render()` runs BaseReport, then Overview, then Outliers. Adding a section = one new subclass and one line in `composeReport`; no `if` chain in the report code.

Why it is real, not decoration: the optional sections of the PRD (overview, statistics, quality, patterns, outliers, charts, AI summary) are exactly the decorators, the user's ticks pick which ones wrap the base report, and the tests check the chain (`report.component...`), the order and what each decorator writes.

**Other new modules (no further pattern):** `PdfWriter` (layout over jsPDF: page cursor, tables with jspdf-autotable, footers with page numbers), `chartPainter` (vector drawing of the five chart types from the Day 7 `ChartBuilder` output), `reportFormat`, `reportRequest` (validation; chart requests go through the Day 7 `parseChartQuery`), `aiSummary` (reuses Day 9 `answerQuestion` with a fixed question), `reportService`, `reportController`, `reportRoutes`, `reportStorage`, model `Report` (Entity). Boundary side: `ReportsPage` -> `ReportsPanel` (ReportPage in the UML) with `GenerateReportForm`, `ReportChartPicker`, `ReportList`; `ReportDetailPage` with `ReportDetails` and `PdfViewer`.

**Report lifecycle (U3):** generating -> generated | failed. A request that is refused (bad request, no analysis, unsuitable chart, AI error) creates nothing; only a failure while drawing or saving the PDF leaves a `failed` record with its message.

**Differences from the submitted diagrams (Day 13):** `Report` has `analysisId`, `analysisVersion`, `sections`, `charts`, `status`, `pageCount`, `sizeBytes`, `storedFileName` (the diagram only has `reportId` and `fileName`); `ReportController.generateReport(id)` became `ReportService.generateReport(datasetId, body)`; `collectAnalysisResults()` is the service reading the newest saved `AnalysisResult`; preview is an extra behaviour (U7) shown by `PdfViewer`.

**Call flow of POST /api/datasets/:id/reports:** validate id and body -> dataset and newest analysis -> check the analysis can supply the sections -> (charts / AI) parse the stored file once, build each chart with `ChartBuilder`, ask Gemini -> save `Report` (generating) -> `composeReport` + `render` -> save PDF file -> mark generated -> response.

Viva Q&A
- Why Decorator and not if-statements? Each section is optional and independent; wrapping lets the user's choice build the report from small classes, and a new section never changes existing code.
- What is the difference between Strategy and Decorator here? Strategy (analysis, charts) swaps ONE algorithm; Decorator stacks several pieces of behaviour so each adds its part after the wrapped one.
- Why are charts drawn on the server instead of copied from the screen? The PDF is made by the server, so there is no browser to capture; the same `ChartBuilder` data that feeds the screen charts is drawn with jsPDF shapes, so the numbers are identical and the result does not depend on the user's browser.
- Why can the PDF not show every alphabet? jsPDF's built-in fonts cover Western European characters; others become `?` and the report says so.
- How do you know the AI summary is not mixed with facts? It sits in its own labelled box, lists the facts the model says it used, names the model, and is produced by the Day 9 assistant under the same grounding rules.
- Why not relax Helmet for the preview? A `blob:` URL belongs to the client's own origin, so the API's frame headers never apply; a test asserts the headers are still there.

## Day 12 - history, deletion and activity (no new design pattern)

No class hierarchy was added. New and changed modules:

| Module | Role |
|---|---|
| `ReportService.deleteReport / deleteForDataset` | `ReportController` operations: delete one report (PDF, then record) or all reports of a dataset |
| `AnalysisService.deleteForDataset` | removes every saved `AnalysisResult` of a dataset |
| `datasetCleanups.js` (`buildDatasetCleanups`) | the list of cleanups passed to `DatasetService` as `relatedCleanups`: conversations, reports, analyses |
| `ActivityService` | read-only service that builds the dashboard feed from `Dataset`, `AnalysisResult` and `Report` (no entity of its own) |

Class-diagram notes for Day 13: `DatasetService` reaches the conversation, report and analysis services only through the
cleanup functions (dependency injection, not a UML association between entities). The composition Dataset 1 -> 0..* AnalysisResult / ChatMessage
of section 1.5 is now enforced on delete, and `Report` is also deleted with its `Dataset`. The dashboard is an extra boundary page (U8) and
`ActivityService` an extra control class (U7: the activity feed is not in the submitted diagrams).

Viva Q&A
- What happens to a dataset's reports when the dataset is deleted? The cleanup list removes the PDF files and the Report records before the Dataset record goes, so nothing is left without an owner.
- What if a step fails halfway? The Dataset record is deleted last and every step is repeatable, so the user presses Delete again.
- Why is the activity feed not stored? Stored events can disagree with the data; events derived from the real records cannot. The cost is that deleted items leave the feed.
