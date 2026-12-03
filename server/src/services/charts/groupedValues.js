import { aggregate, aggregationLabel } from "../analysis/aggregation.js";
import { readCategory, readNumber } from "../analysis/cellValues.js";
import { chartError } from "../../utils/chartErrors.js";

// Shared by the bar and pie strategies: groups rows by a category column and aggregates a
// numeric column (or counts records) per group.

/** Normalizes the aggregation for a grouped chart and rejects impossible combinations. */
export function resolveGroupedAggregation({ yColumn, aggregation, allowed, chartLabel }) {
  if (!yColumn) {
    if (aggregation && aggregation !== "count") {
      throw chartError(`"${aggregation}" needs a numeric Y column. Choose a Y column, or use "count" to count records.`);
    }
    return "count";
  }
  const chosen = aggregation ?? "sum";
  if (chosen === "count") {
    throw chartError(`With a Y column choose sum, average, median, minimum or maximum. To count records, leave Y empty.`);
  }
  if (!allowed.includes(chosen)) {
    throw chartError(
      `A ${chartLabel} supports ${allowed.join(" or ")} only, because its parts must add up to a total. Use a bar chart for "${chosen}".`,
    );
  }
  return chosen;
}

/**
 * @returns {{groups: Map<string, number[]>, counts: Map<string, number>, usedRecords: number,
 *   hasNegative: boolean}}
 *   Rows with a missing category (or, when yColumn is set, a missing/non-numeric measure) are skipped.
 */
export function groupRows(rows, xColumn, yColumn) {
  const values = new Map();
  const counts = new Map();
  let usedRecords = 0;
  let hasNegative = false;
  for (const row of rows) {
    const label = readCategory(row[xColumn.index]);
    if (label === null) continue;
    if (yColumn) {
      const value = readNumber(row[yColumn.index]);
      if (value === null) continue;
      if (value < 0) hasNegative = true;
      if (!values.has(label)) values.set(label, []);
      values.get(label).push(value);
    }
    counts.set(label, (counts.get(label) ?? 0) + 1);
    usedRecords += 1;
  }
  return { groups: values, counts, usedRecords, hasNegative };
}

/** One entry per group: { label, value, count }. Groups whose value is not finite are dropped. */
export function summarizeGroups({ groups, counts }, yColumn, aggregation) {
  const entries = [];
  let droppedGroups = 0;
  for (const [label, count] of counts) {
    const value = yColumn ? aggregate(groups.get(label), aggregation) : count;
    if (value === null) droppedGroups += 1;
    else entries.push({ label, value, count });
  }
  return { entries, droppedGroups };
}

/** Title and legend label, e.g. "Sum of Revenue by Region" / "Number of records by Region". */
export function groupedLabels(xColumn, yColumn, aggregation) {
  if (!yColumn) return { title: `Number of records by ${xColumn.name}`, seriesLabel: "Records" };
  const seriesLabel = `${aggregationLabel(aggregation)} of ${yColumn.name}`;
  return { title: `${seriesLabel} by ${xColumn.name}`, seriesLabel };
}

export const NO_ROWS_MESSAGE = (xColumn, yColumn) =>
  yColumn
    ? `No row has a value in both "${xColumn.name}" and "${yColumn.name}", so there is nothing to chart.`
    : `"${xColumn.name}" has no values, so there is nothing to chart.`;
