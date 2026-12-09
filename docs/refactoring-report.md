# Phase C — Code Smells and Refactoring Report

**Course:** SE321 Software Construction and Development  
**Project:** DataLens  
**Phase:** C — Code Smells and Refactoring

## 1. Objective and approach

The purpose of Phase C was to improve the maintainability of the existing DataLens implementation without changing its API contracts or intended behavior. I identified three long or multi-responsibility methods, extracted cohesive operations, and retained the existing validation, calculation, and response rules. Each refactoring was committed separately.

The measurements below compare the original source snapshot with the refactored source. They measure the **entry methods**, not total module size: extracted logic still exists in new helper functions. Therefore, the reductions demonstrate improved method size and separation of responsibilities, **not a reduction in total program complexity**.

## 2. Smell 1 — Complex conditional and long method

- **File:** `server/src/services/explorer/explorerQuery.js`
- **Method:** `normalizeFilter(raw)`
- **Problem:** Filter validation handled operator selection, text normalization, numeric bounds, and date bounds in one method. The `between` branch added substantial conditional logic to an already multi-purpose method.
- **Technique:** **Extract Method** — moved the numeric/date bound logic to `normalizeBetweenFilter(raw, column, op)`.

**Before (excerpt):**

```js
// Inside normalizeFilter
const hasNumbers = raw.min !== undefined || raw.max !== undefined;
const hasDates = raw.from !== undefined || raw.to !== undefined;
if (hasNumbers && hasDates) throw explorerError(`A "between" filter uses min/max OR from/to, not both.`);
if (!hasNumbers && !hasDates) throw explorerError(`A "between" filter needs at least one bound.`);

if (hasNumbers) {
  const min = raw.min === undefined || raw.min === null || raw.min === "" ? null : boundNumber(raw.min, "min");
  // ... additional bounds validation and numeric/date branches
}
```

**After (excerpt):**

```js
// Inside normalizeFilter
if (op === "equals") {
  if (typeof raw.value === "boolean") return { column, op, value: raw.value };
  return { column, op, value: textValue(raw.value) };
}
return normalizeBetweenFilter(raw, column, op);
```

The extracted helper retains the existing error messages and boundary rules. The original method now focuses on operator dispatch, while the helper validates the `between` operator.

**Verification:** `tests/explorerQuery.test.js` and `tests/phaseCRefactoring.test.js` (focused cases passed).  
**Commit:** `refactor(phase-c): extract explorer between-filter normalization`

## 3. Smell 2 — Multiple responsibilities in an aggregation method

- **File:** `server/src/services/ai/tools/aggregateTool.js`
- **Method:** `runAggregate(args, dataset, deps)`
- **Problem:** A single method validated arguments, selected columns, generated grouped bar-chart aggregates, and calculated scalar aggregates. These two calculation paths are conceptually different.
- **Technique:** **Extract Method / Separate Responsibilities** — extracted `aggregateByGroup(...)` and `aggregateOverall(...)`.

**Before (excerpt):**

```js
if (hasGroup) {
  const group = findColumnByName(columns, args.groupBy, "groupBy column");
  const chart = chartBuilder.build(
    { type: "bar", x: group.index, y: measure ? measure.index : null,
      aggregation: measure ? aggregation : null, bins: null,
      granularity: null, limit: args.top ?? null },
    { columns, rows },
  );
  // ... assemble grouped result
}
// ... collect numeric values and calculate an overall result
```

**After (excerpt):**

```js
if (hasGroup) {
  return aggregateByGroup(args, { columns, rows }, { chartBuilder }, aggregation, measure);
}
return aggregateOverall(rows, aggregation, measure);
```

The grouped path still delegates to the existing chart strategy. The overall path still uses the original numeric reader and aggregation helper, including missing-value counts and error handling.

**Verification:** `tests/phaseCRefactoring.test.js` tests scalar and grouped results (passed).  
**Commit:** `refactor(phase-c): separate grouped and scalar aggregation paths`

## 4. Smell 3 — Long method and duplicated response fields

- **File:** `server/src/services/datasetRows.js`
- **Method:** `loadDatasetRows(record, paging, options, request)`
- **Problem:** One method both loaded the stored dataset and implemented two different pagination flows. Both response objects repeated `sheetName`, `page`, `limit`, and `totalDatasetRows`.
- **Technique:** **Extract Method / Remove Duplicate Code** — extracted `loadQueriedPage(...)`, `loadUnfilteredPage(...)`, and `pageMetadata(...)`.

**Before (excerpt):**

```js
if (isActiveRequest(request)) {
  // ... query and paginate matching rows
  return {
    sheetName: parsed.sheetName, page, limit,
    totalRows: totalMatching,
    totalPages: paginate({ page, limit, totalItems: totalMatching }).totalPages,
    totalDatasetRows: parsed.rowCount,
    appliedQuery: describeRequest(request), rows: items,
  };
}
// ... build the unfiltered page and repeat the shared response fields
```

**After (excerpt):**

```js
const parsed = await parseStoredDataset(record, { baseDir, logger });
return isActiveRequest(request)
  ? loadQueriedPage(record, parsed, { page, limit }, request)
  : loadUnfilteredPage(parsed, { page, limit });
```

Both extracted paths reuse:

```js
function pageMetadata(parsed, { page, limit }) {
  return { sheetName: parsed.sheetName, page, limit, totalDatasetRows: parsed.rowCount };
}
```

The response fields and order of filtering and pagination are preserved. This change still requires execution of the existing dataset-row regression tests in the fully installed development environment.

**Verification:** JavaScript syntax check passed. The dataset-row regression test could not execute because the pinned `xlsx` dependency was unavailable in this environment.  
**Commit:** `refactor(phase-c): extract dataset row pagination paths`

## 5. Before-and-after metrics

The metrics were calculated from the original imported source snapshot and the final refactored source. For each named entry method, **nonblank lines** count nonempty source lines from its function declaration through its closing brace. **Direct `if` statements** count literal `if (` occurrences within that same method. These are reproducible source-level indicators of method size and branching, not SonarQube cyclomatic-complexity scores.

| Entry method | Nonblank lines before | Nonblank lines after | Reduction | Direct `if` statements before → after |
|---|---:|---:|---:|---:|
| `normalizeFilter` | 38 | 21 | 17 (44.7%) | 14 → 7 |
| `runAggregate` | 70 | 29 | 41 (58.6%) | 10 → 6 |
| `loadDatasetRows` | 51 | 12 | 39 (76.5%) | 1 → 0 |
| **Combined entry-method totals** | **159** | **62** | **97 (61.0%)** | **25 → 13** |

**Interpretation:** The three entry methods became shorter and their responsibilities are more clearly separated. Their extracted helpers still contain the required validation and calculation logic. This table does not establish a project-wide reduction in duplicated code or total cyclomatic complexity.

## 6. Regression testing and limitations

The following checks were executed on the Phase C snapshot:

| Check | Result |
|---|---|
| `node --check` for each of the three modified production modules | Passed |
| `node --test tests/explorerQuery.test.js tests/phaseCRefactoring.test.js` | **21 passed, 0 failed** |
| `node --test tests/aiTools.test.js tests/datasetRows.test.js` | **Not completed** — the `xlsx` package was unavailable in this environment |
| Frontend unit tests (`node --test tests/*.test.js`) | **146 passed, 0 failed** |
| Complete backend test suite | **Not verified here** — project dependencies were not fully installed |
| Backend dependency installation (`npm ci --offline --ignore-scripts`) | **Blocked:** pinned SheetJS `xlsx` archive was not available in the npm cache |
| ESLint / SonarQube / frontend build | Not run in this environment |

The earlier Phase B coverage and test totals are historical evidence and are **not** presented as Phase C regression results. To complete verification on the development PC, install the dependencies and run:

```powershell
cd C:\dev\datalens\server
npm ci
npm test
cd ..\client
npm ci
npm test
npm run lint
npm run build
```

Any failures must be investigated before submitting Phase C as fully verified. A clean full regression run is still required to establish that all existing behavior remains intact.

## 7. Refactoring commits

The repository archive included the original `.git` directory. I created the `phase-c-refactoring` branch from `se321-final-submission` at commit `d2b4d2e`, preserving the existing Phase B history. The following commits are descendants of that commit:

1. `e3f04dc` — `refactor(phase-c): extract explorer between-filter normalization`
2. `da681b0` — `refactor(phase-c): separate grouped and scalar aggregation paths`
3. `474eca4` — `refactor(phase-c): extract dataset row pagination paths`
4. `f90eacb` — `test(phase-c): verify explorer bounds and aggregation behavior`
5. `f35996e` — `docs(phase-c): document three smells and measured improvements`

The branch is local to the delivered archive; these commits have not been pushed to GitHub. The Phase C report update following verification is recorded in a subsequent documentation commit.

## 8. Conclusion

I refactored three code smells using method extraction and removal of duplicated response fields. The affected entry methods are shorter, and their validation, calculation, and pagination responsibilities are easier to follow. The focused backend tests and the full frontend unit-test suite passed. Full backend regression verification remains necessary in the normal development environment before the phase can be considered fully complete.
