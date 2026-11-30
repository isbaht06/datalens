import { isMissingValue } from "../../../utils/missingValues.js";
import { isNumericMeasure } from "../../profiling/inferColumnTypes.js";
import { summarizeNumbers } from "../statisticsMath.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-05): potential outliers by the IQR (Tukey) rule (D54).
//
//   lower fence = Q1 - 1.5 * IQR        upper fence = Q3 + 1.5 * IQR
//
// Quartiles are the same linear-interpolation quartiles as the statistics (statisticsMath.js).
// Only columns typed "numeric" are checked (isNumericMeasure), so identifiers are excluded.
// A column is SKIPPED, with a reason, when it has fewer than 4 valid values (quartiles of so
// few values say little) or when IQR is 0 (the fences would collapse onto the middle value).
// Outliers are potential anomalies, not errors: nothing is removed or changed.

export const IQR_MULTIPLIER = 1.5;
export const MIN_VALUES = 4;
const EXAMPLES_LIMIT = 10;

const toNumber = (cell) => (typeof cell === "number" ? cell : Number(String(cell).trim()));

function analyzeColumn(column, rows) {
  // Keep the row number with each value so examples can point at the real row.
  const entries = [];
  rows.forEach((row, rowIndex) => {
    const cell = row[column.index];
    if (isMissingValue(cell)) return;
    const value = toNumber(cell);
    if (Number.isFinite(value)) entries.push({ rowNumber: rowIndex + 1, value });
  });

  const base = { index: column.index, name: column.name, validCount: entries.length };
  if (entries.length < MIN_VALUES) return { ...base, status: "skipped", reason: "TOO_FEW_VALUES" };

  const summary = summarizeNumbers(entries.map((entry) => entry.value));
  if (summary.iqr === 0) {
    return { ...base, status: "skipped", reason: "NO_SPREAD", q1: summary.q1, q3: summary.q3, iqr: 0 };
  }

  const lowerFence = summary.q1 - IQR_MULTIPLIER * summary.iqr;
  const upperFence = summary.q3 + IQR_MULTIPLIER * summary.iqr;
  const found = [];
  for (const { rowNumber, value } of entries) {
    if (value < lowerFence) found.push({ rowNumber, value, side: "low", distance: lowerFence - value });
    else if (value > upperFence) found.push({ rowNumber, value, side: "high", distance: value - upperFence });
  }
  // Furthest beyond a fence first; ties by row number.
  found.sort((a, b) => b.distance - a.distance || a.rowNumber - b.rowNumber);

  return {
    ...base,
    status: "analyzed",
    min: summary.min,
    max: summary.max,
    q1: summary.q1,
    q3: summary.q3,
    iqr: summary.iqr,
    lowerFence,
    upperFence,
    outlierCount: found.length,
    lowCount: found.filter((item) => item.side === "low").length,
    highCount: found.filter((item) => item.side === "high").length,
    outlierPercent: (found.length / entries.length) * 100,
    examples: found
      .slice(0, EXAMPLES_LIMIT)
      .map(({ rowNumber, value, side }) => ({ rowNumber, value, side })),
  };
}

export class OutlierIqrStrategy extends AnalysisStrategy {
  get key() {
    return "outliers";
  }

  analyze({ columns, rows }) {
    const results = columns.filter(isNumericMeasure).map((column) => analyzeColumn(column, rows));
    const analyzed = results.filter((item) => item.status === "analyzed");
    return {
      method: "IQR",
      multiplier: IQR_MULTIPLIER,
      minValues: MIN_VALUES,
      analyzedCount: analyzed.length,
      skippedCount: results.length - analyzed.length,
      columnsWithOutliers: analyzed.filter((item) => item.outlierCount > 0).length,
      totalOutliers: analyzed.reduce((total, item) => total + item.outlierCount, 0),
      columns: results,
    };
  }
}
