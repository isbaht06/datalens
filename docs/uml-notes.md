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
