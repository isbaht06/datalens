import { isMissingValue } from "../../../utils/missingValues.js";
import { parseIsoDate } from "../../profiling/inferColumnTypes.js";
import { summarizeNumbers } from "../statisticsMath.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-04): descriptive statistics for every column, by column type.
//
// Rules (documented for the README and the viva):
//  - "Missing" is the single rule in utils/missingValues.js (D44). Missing cells are counted
//    but never enter any statistic.
//  - Numeric statistics are calculated ONLY for columns typed "numeric" (isNumericMeasure,
//    D44). Identifiers get a distinct count only, never a mean or quartiles.
//  - Standard deviation is the SAMPLE SD (n - 1); it is null for a single value, 0 for a
//    constant column. Quartiles use linear interpolation.
//  - Categorical counts are case-sensitive after trimming spaces; the top 10 values are kept.
//  - Nothing is rounded here (the UI formats numbers) and no result is NaN or Infinity.

const TOP_VALUES_LIMIT = 10;
const MS_PER_DAY = 86400000;
const TRUE_TEXT = /^true$/i;

const asText = (cell) => String(cell).trim();

// Counts how often each (trimmed) value occurs.
function countValues(values) {
  const counts = new Map();
  for (const value of values) {
    const key = asText(value);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// ---- one summarizer per column type; each gets the NON-MISSING values only ----

function summarizeNumeric(values) {
  const numbers = values
    .map((cell) => (typeof cell === "number" ? cell : Number(asText(cell))))
    .filter(Number.isFinite);
  const summary = summarizeNumbers(numbers);
  return summary ? { kind: "numeric", ...summary } : { kind: "empty" };
}

function summarizeCategorical(values) {
  const counts = countValues(values);
  // Most frequent first; equal counts are ordered by value so the output is stable.
  const ranked = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0),
  );
  const top = ranked.slice(0, TOP_VALUES_LIMIT);
  const shown = top.reduce((total, [, count]) => total + count, 0);
  return {
    kind: "categorical",
    distinctCount: counts.size,
    topValues: top.map(([value, count]) => ({
      value,
      count,
      percent: (count / values.length) * 100,
    })),
    otherCount: values.length - shown, // values outside the top list
  };
}

function summarizeIdentifier(values) {
  const distinct = new Set(values.map(asText)).size;
  return {
    kind: "identifier",
    distinctCount: distinct,
    isUnique: distinct === values.length,
  };
}

function summarizeBoolean(values) {
  const trueCount = values.filter(
    (cell) =>
      cell === true ||
      (typeof cell === "string" && TRUE_TEXT.test(cell.trim())),
  ).length;
  return {
    kind: "boolean",
    trueCount,
    falseCount: values.length - trueCount,
  };
}

function summarizeDate(values) {
  let earliest = null;
  let latest = null;
  for (const cell of values) {
    const time = parseIsoDate(cell);
    if (time === null) continue; // cannot happen for a "date" column (100% rule)
    if (earliest === null || time < earliest.time)
      earliest = { time, text: asText(cell) };
    if (latest === null || time > latest.time)
      latest = { time, text: asText(cell) };
  }
  if (earliest === null) return { kind: "empty" };
  return {
    kind: "date",
    earliest: earliest.text, // the original text, never reformatted
    latest: latest.text,
    spanDays: (latest.time - earliest.time) / MS_PER_DAY,
    distinctCount: new Set(values.map(asText)).size,
  };
}

//mapping between a column type and the function responsible
//for calculating its statistics.
const SUMMARIZERS = {
  numeric: summarizeNumeric,
  identifier: summarizeIdentifier,
  boolean: summarizeBoolean,
  date: summarizeDate,
  categorical: summarizeCategorical,
};

// A column with a type but no valid values cannot happen (type null means all missing),
// but the guard keeps the result safe if the stored type and the file ever disagree.
function summarizeColumn(column, cells) {
  const valid = cells.filter((cell) => !isMissingValue(cell));
  const missingCount = cells.length - valid.length;
  const summarize =
    valid.length === 0
      ? null
      : (SUMMARIZERS[column.type] ?? summarizeCategorical);
  return {
    index: column.index,
    name: column.name,
    originalName: column.originalName ?? column.name,
    type: column.type ?? null,
    totalCount: cells.length,
    validCount: valid.length,
    missingCount,
    missingPercent:
      cells.length === 0 ? 0 : (missingCount / cells.length) * 100,
    details: summarize ? summarize(valid) : { kind: "empty" },
  };
}

export class StatisticsStrategy extends AnalysisStrategy {
  get key() {
    return "statistics";
  }

  analyze({ columns, rows }) {
    return {
      rowCount: rows.length,
      columnCount: columns.length,
      columns: columns.map((column) =>
        summarizeColumn(
          column,
          rows.map((row) => row[column.index]),
        ),
      ),
    };
  }
}
