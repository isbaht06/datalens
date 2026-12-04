// Builds the BOUNDED, VERIFIED context that Gemini receives (PRD FR-08, architecture section 7).
//
// "Verified" means every number comes from the saved analysis (Days 5-7) or from the stored file
// itself; nothing is calculated or guessed here. "Bounded" means the text never exceeds
// `maxChars`: each section is shrunk (fewer list items) and, if it still does not fit, left out.
// What was shortened or left out is written INTO the context (`notes`) so Gemini can say so
// instead of pretending to know. Numbers are shortened to 8 significant digits (prompt only).
//
// Sections, in priority order (the first ones win when space is short):
//   columns, missing, duplicates, outliers, correlations, categories, groupComparisons,
//   trends, sampleRows

export const SAMPLE_ROW_COUNT = 15;
export const MAX_CELL_CHARS = 80;
const MAX_FILE_NAME_CHARS = 120;
const NOTES_RESERVE = 900; // room for the notes block and JSON punctuation
const LIMITS = [Infinity, 100, 50, 25, 10, 5, 3, 1]; // how many list items a section may keep

// Which saved-analysis key each section needs (to tell Gemini what was never computed).
const SOURCE_KEY = {
  columns: "statistics",
  missing: "missing",
  duplicates: "duplicates",
  outliers: "outliers",
  correlations: "correlations",
  categories: "patterns",
  groupComparisons: "patterns",
  trends: "trends",
};

const shortText = (text, max) => {
  const value = String(text);
  return value.length > max ? `${value.slice(0, max)}…` : value;
};

/** Recursively shortens floats such as 33.33333333333333 to 8 significant digits. */
function roundNumbers(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Number(value.toPrecision(8)) : null;
  if (Array.isArray(value)) return value.map(roundNumbers);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, roundNumbers(inner)]));
  }
  return value;
}

// A section builder returns { value, shown, total } for a given list limit.
function withList(scalars, listName, items, limit, mapItem = (item) => item) {
  const shownItems = items.slice(0, limit).map(mapItem);
  return { value: { ...scalars, [listName]: shownItems }, shown: shownItems.length, total: items.length };
}

const compactColumn = (column) => {
  // `details.kind` repeats the type, so it is dropped.
  const { kind: _kind, ...details } = column.details ?? {};
  return {
    name: column.name,
    type: column.type,
    validCount: column.validCount,
    missingCount: column.missingCount,
    ...details,
  };
};

function sectionBuilders(results, { columns, rows }) {
  const builders = {};

  if (results.statistics) {
    builders.columns = (limit) =>
      withList({ rowCount: results.statistics.rowCount }, "items", results.statistics.columns ?? [], limit, compactColumn);
  }

  if (results.missing) {
    const missing = results.missing;
    const withMissing = (missing.columns ?? []).filter((column) => column.missingCount > 0);
    builders.missing = (limit) =>
      withList(
        {
          totalCells: missing.totalCells,
          missingCells: missing.missingCells,
          missingPercent: missing.missingPercent,
          rowsWithMissing: missing.rowsWithMissing,
          completeRows: missing.completeRows,
        },
        "columnsWithMissing",
        withMissing,
        limit,
        (column) => ({ name: column.name, missingCount: column.missingCount, missingPercent: column.missingPercent }),
      );
  }

  if (results.duplicates) {
    const duplicates = results.duplicates;
    builders.duplicates = (limit) =>
      withList(
        {
          rule: "whole rows compared as trimmed text; the first occurrence is not counted as a duplicate",
          duplicateCount: duplicates.duplicateCount,
          duplicatePercent: duplicates.duplicatePercent,
          uniqueRowCount: duplicates.uniqueRowCount,
          repeatedRowGroups: duplicates.repeatedRowGroups,
        },
        "examples",
        (duplicates.examples ?? []).slice(0, 3),
        limit,
      );
  }

  if (results.outliers) {
    const outliers = results.outliers;
    builders.outliers = (limit) =>
      withList(
        {
          method: outliers.method,
          multiplier: outliers.multiplier,
          totalOutliers: outliers.totalOutliers,
          columnsWithOutliers: outliers.columnsWithOutliers,
          note: "potential anomalies, not errors",
        },
        "columns",
        outliers.columns ?? [],
        limit,
        (column) => ({ ...column, examples: (column.examples ?? []).slice(0, 3) }),
      );
  }

  if (results.correlations) {
    const correlations = results.correlations;
    builders.correlations = (limit) =>
      withList(
        { method: correlations.method, note: "correlation is not causation", skippedColumns: correlations.skippedColumns ?? [] },
        "pairs",
        correlations.pairs ?? [],
        limit,
        ({ aIndex: _a, bIndex: _b, ...pair }) => pair,
      );
  }

  if (results.patterns) {
    const patterns = results.patterns;
    builders.categories = (limit) =>
      withList({ skippedColumns: patterns.skippedColumns ?? [] }, "items", patterns.categories ?? [], limit, (category) => ({
        name: category.name,
        validCount: category.validCount,
        distinctCount: category.distinctCount,
        topValues: (category.topValues ?? []).slice(0, 5),
        otherCount: category.otherCount,
      }));
    builders.groupComparisons = (limit) =>
      withList({ note: "averages per group, descriptive only" }, "items", patterns.comparisons ?? [], limit, (comparison) => ({
        category: comparison.categoryName,
        measure: comparison.measureName,
        status: comparison.status,
        reason: comparison.reason,
        usedRecords: comparison.usedRecords,
        groupCount: comparison.groupCount,
        overallMean: comparison.overallMean,
        highest: comparison.highest,
        lowest: comparison.lowest,
        groups: (comparison.groups ?? []).slice(0, 5),
      }));
  }

  if (results.trends) {
    const trends = results.trends;
    builders.trends = (limit) =>
      withList(
        { status: trends.status, reason: trends.reason ?? null, isForecast: false },
        "dateColumns",
        trends.dateColumns ?? [],
        limit,
        (dateColumn) => ({
          name: dateColumn.name,
          status: dateColumn.status,
          granularity: dateColumn.granularity,
          firstPeriod: dateColumn.firstPeriod,
          lastPeriod: dateColumn.lastPeriod,
          populatedPeriods: dateColumn.populatedPeriods,
          series: (dateColumn.series ?? []).map((series) => ({
            label: series.label,
            status: series.status,
            reason: series.reason,
            ...(series.trend ?? {}),
          })),
        }),
      );
  }

  // The first rows of the file: a small sample, never the whole dataset.
  builders.sampleRows = (limit) => {
    const count = Math.min(limit, SAMPLE_ROW_COUNT, rows.length);
    const sample = rows.slice(0, count).map((row, position) => ({
      row: position + 1,
      values: columns.map((column) => {
        const cell = row[column.index];
        return typeof cell === "string" ? shortText(cell, MAX_CELL_CHARS) : (cell ?? null);
      }),
    }));
    return {
      value: { note: "the first rows of the file only", columns: columns.map((column) => column.name), rows: sample },
      shown: sample.length,
      total: Math.min(rows.length, SAMPLE_ROW_COUNT),
    };
  };

  return builders;
}

// Tries ever smaller list limits until the section fits; returns null if even 1 item does not.
function fitSection(build, remaining) {
  for (const limit of LIMITS) {
    const { value, shown, total } = build(limit);
    const size = JSON.stringify(roundNumbers(value)).length;
    if (size <= remaining) return { value, size, shown, total };
  }
  return null;
}

const SECTION_ORDER = [
  "columns",
  "missing",
  "duplicates",
  "outliers",
  "correlations",
  "categories",
  "groupComparisons",
  "trends",
  "sampleRows",
];

/**
 * @param {object} input
 * @param {{originalName: string, fileType: string, sheetName: string|null, rowCount: number, columnCount: number}} input.record
 * @param {Array<{index:number, name:string, type:string|null}>} input.columns  resolved columns
 * @param {Array[]} input.rows  the full parsed rows (only the first few are ever used)
 * @param {{version: number, computedAt: any, results: object}} input.analysis  newest saved analysis
 * @param {number} maxChars  hard limit for the serialized context
 * @returns {{text: string, context: object, notes: {truncated: string[], omitted: string[], notComputed: string[]}}}
 */
export function buildContext({ record, columns, rows, analysis }, maxChars) {
  const results = analysis.results ?? {};
  const dataset = {
    fileName: shortText(record.originalName, MAX_FILE_NAME_CHARS),
    fileType: record.fileType,
    worksheet: record.sheetName ?? null,
    rowCount: record.rowCount,
    columnCount: record.columnCount,
    analysisVersion: analysis.version,
    analyzedAt: analysis.computedAt instanceof Date ? analysis.computedAt.toISOString() : (analysis.computedAt ?? null),
    // Every column name and type, so exact names are known even when the statistics are shortened.
    schema: columns.map((column) => ({ name: column.name, type: column.type })),
  };

  const builders = sectionBuilders(results, { columns, rows });
  const notes = { truncated: [], omitted: [], notComputed: [] };
  const included = {};
  let remaining = maxChars - JSON.stringify(roundNumbers(dataset)).length - NOTES_RESERVE;

  for (const key of SECTION_ORDER) {
    const build = builders[key];
    if (!build) {
      const source = SOURCE_KEY[key];
      if (source && !notes.notComputed.includes(source)) notes.notComputed.push(source);
      continue;
    }
    const fitted = fitSection(build, remaining);
    if (!fitted) {
      notes.omitted.push(key);
      continue;
    }
    remaining -= fitted.size;
    included[key] = fitted.value;
    if (fitted.shown < fitted.total) notes.truncated.push(`${key}: showing ${fitted.shown} of ${fitted.total}`);
  }

  const serialize = () =>
    JSON.stringify(roundNumbers({ dataset, ...included, notes }))
      // "<" is escaped so a cell can never forge the delimiter tags around this block (still valid JSON).
      .replace(/</g, "\\u003c");

  // Safety net: if the notes pushed the text over the limit, drop sections from the end.
  let text = serialize();
  const keys = Object.keys(included);
  while (text.length > maxChars && keys.length > 0) {
    const last = keys.pop();
    delete included[last];
    notes.omitted.push(last);
    text = serialize();
  }

  return { text, context: { dataset, ...included, notes }, notes };
}
