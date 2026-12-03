import { isNumericMeasure } from "../../profiling/inferColumnTypes.js";
import { aggregate } from "../aggregation.js";
import { compareLabels, readCategory, readNumber } from "../cellValues.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-05): categorical frequency and group comparison patterns (D59).
//
//  - Grouping columns: type "categorical" or "boolean" with 2 to 25 distinct values.
//    Others are listed in skippedColumns with a reason (SINGLE_VALUE, HIGH_CARDINALITY,
//    IDENTIFIER). Identifiers are never used as groups.
//  - frequency: the top 10 values with count and share (same trimming and case rule as the
//    statistics).
//  - comparisons: for each eligible grouping column x each numeric measure, in COLUMN ORDER,
//    up to 20 combinations. The rest are counted in omittedCombinations (not silently dropped);
//    the Visualization Explorer can chart any combination.
//  - A comparison uses rows where both the category and the measure are valid. It shows the
//    top 10 groups by average (highest first); highest/lowest are chosen over ALL groups.
//    Differences are descriptive: no significance test is performed.

export const MIN_DISTINCT = 2;
export const MAX_DISTINCT = 25;
export const MAX_COMPARISONS = 20;
const GROUPS_SHOWN = 10;
const TOP_VALUES = 10;

function describeGroupingColumn(column, rows) {
  const counts = new Map();
  let validCount = 0;
  for (const row of rows) {
    const label = readCategory(row[column.index]);
    if (label === null) continue;
    validCount += 1;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const base = { index: column.index, name: column.name, type: column.type };
  if (counts.size < MIN_DISTINCT) return { skipped: { ...base, reason: "SINGLE_VALUE" } };
  if (counts.size > MAX_DISTINCT) return { skipped: { ...base, reason: "HIGH_CARDINALITY", distinctCount: counts.size } };

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || compareLabels(a[0], b[0]));
  return {
    eligible: {
      ...base,
      validCount,
      distinctCount: counts.size,
      topValues: ranked.slice(0, TOP_VALUES).map(([value, count]) => ({
        value,
        count,
        percent: (count / validCount) * 100,
      })),
      otherCount: validCount - ranked.slice(0, TOP_VALUES).reduce((total, [, count]) => total + count, 0),
    },
  };
}

function compare(category, measure, rows) {
  const base = {
    categoryIndex: category.index,
    categoryName: category.name,
    measureIndex: measure.index,
    measureName: measure.name,
  };
  const groups = new Map();
  let usedRecords = 0;
  const all = [];
  for (const row of rows) {
    const label = readCategory(row[category.index]);
    const value = readNumber(row[measure.index]);
    if (label === null || value === null) continue;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(value);
    all.push(value);
    usedRecords += 1;
  }

  const summaries = [...groups.entries()]
    .map(([value, numbers]) => ({
      value,
      count: numbers.length,
      mean: aggregate(numbers, "mean"),
      sum: aggregate(numbers, "sum"),
      min: aggregate(numbers, "min"),
      max: aggregate(numbers, "max"),
    }))
    .filter((group) => group.mean !== null && group.sum !== null); // drops overflow only
  if (summaries.length < 2) {
    return { ...base, status: "skipped", reason: "NOT_ENOUGH_GROUPS", usedRecords, groupCount: summaries.length };
  }

  summaries.sort((a, b) => b.mean - a.mean || compareLabels(a.value, b.value));
  const highest = summaries[0];
  const lowest = summaries[summaries.length - 1];
  const spread = highest.mean - lowest.mean;
  return {
    ...base,
    status: "analyzed",
    usedRecords,
    groupCount: summaries.length,
    overallMean: aggregate(all, "mean"),
    highest: { value: highest.value, mean: highest.mean, count: highest.count },
    lowest: { value: lowest.value, mean: lowest.mean, count: lowest.count },
    spread: Number.isFinite(spread) ? spread : null,
    groups: summaries.slice(0, GROUPS_SHOWN),
    omittedGroups: Math.max(0, summaries.length - GROUPS_SHOWN),
  };
}

export class CategoryPatternStrategy extends AnalysisStrategy {
  get key() {
    return "patterns";
  }

  analyze({ columns, rows }) {
    const categories = [];
    const skippedColumns = [];
    for (const column of columns) {
      if (column.type === "identifier") {
        skippedColumns.push({ index: column.index, name: column.name, type: column.type, reason: "IDENTIFIER" });
      } else if (column.type === "categorical" || column.type === "boolean") {
        const described = describeGroupingColumn(column, rows);
        if (described.eligible) categories.push(described.eligible);
        else skippedColumns.push(described.skipped);
      }
    }

    const measures = columns.filter(isNumericMeasure);
    const combinations = [];
    for (const category of categories) {
      for (const measure of measures) combinations.push([category, measure]);
    }
    const comparisons = combinations
      .slice(0, MAX_COMPARISONS)
      .map(([category, measure]) => compare(category, measure, rows));

    return {
      maxComparisons: MAX_COMPARISONS,
      measureCount: measures.length,
      categories,
      skippedColumns,
      comparisons,
      totalCombinations: combinations.length,
      omittedCombinations: Math.max(0, combinations.length - MAX_COMPARISONS),
    };
  }
}
