import { compareLabels } from "../analysis/cellValues.js";
import { chartError } from "../../utils/chartErrors.js";
import { ChartStrategy, byValueDescending, columnRef, pickColumn, recordMeta } from "./ChartStrategy.js";
import {
  NO_ROWS_MESSAGE,
  groupRows,
  groupedLabels,
  resolveGroupedAggregation,
  summarizeGroups,
} from "./groupedValues.js";

// Pie / donut chart: the share of each category in a total.
//   X  category or boolean column;  Y  optional numeric column (empty = count the records)
//   aggregation  count or sum only (shares of a total must be additive; default sum with Y)
//   limit  slices to show, 2-12, default 8; the smaller groups are combined into "Other"
// Safety rules: a negative value in Y is rejected (a share of a total cannot be negative),
// groups with a value of exactly 0 are not drawn (counted in meta.zeroGroups), and a total of
// 0 is rejected instead of dividing by zero.
export const PIE_DEFAULT_LIMIT = 8;
export const PIE_MIN_LIMIT = 2;
export const PIE_MAX_LIMIT = 12;

export class PieChartStrategy extends ChartStrategy {
  get type() {
    return "pie";
  }

  build({ columns, rows }, request) {
    const xColumn = pickColumn(columns, request.x, "X", "pie chart", ["categorical", "boolean"]);
    const yColumn = request.y === null ? null : pickColumn(columns, request.y, "Y", "pie chart", ["numeric"]);
    const aggregation = resolveGroupedAggregation({
      yColumn,
      aggregation: request.aggregation,
      allowed: ["sum"],
      chartLabel: "pie chart",
    });
    const limit = request.limit ?? PIE_DEFAULT_LIMIT;
    if (limit < PIE_MIN_LIMIT || limit > PIE_MAX_LIMIT) {
      throw chartError(`A pie chart can show ${PIE_MIN_LIMIT} to ${PIE_MAX_LIMIT} slices. Choose a number in that range.`);
    }

    const grouped = groupRows(rows, xColumn, yColumn);
    if (grouped.hasNegative) {
      throw chartError(
        `"${yColumn.name}" contains negative values, and a pie chart shows shares of a total. Use a bar chart instead.`,
      );
    }
    const { entries, droppedGroups } = summarizeGroups(grouped, yColumn, aggregation);
    if (entries.length === 0) throw chartError(NO_ROWS_MESSAGE(xColumn, yColumn));

    const drawable = entries.filter((entry) => entry.value > 0);
    const zeroGroups = entries.length - drawable.length;
    const total = drawable.reduce((running, entry) => running + entry.value, 0);
    if (drawable.length === 0 || total === 0 || !Number.isFinite(total)) {
      throw chartError(`The total of every group is 0, so a pie chart has nothing to show. Use a bar chart instead.`);
    }

    drawable.sort((a, b) => byValueDescending(a, b, compareLabels));
    const shown = drawable.slice(0, limit);
    const rest = drawable.slice(limit);
    const slices = shown.map((entry) => ({ ...entry, percent: (entry.value / total) * 100 }));
    if (rest.length > 0) {
      const otherValue = rest.reduce((running, entry) => running + entry.value, 0);
      slices.push({
        label: "Other",
        value: otherValue,
        count: rest.reduce((running, entry) => running + entry.count, 0),
        percent: (otherValue / total) * 100,
        isOther: true,
      });
    }

    const { title, seriesLabel } = groupedLabels(xColumn, yColumn, aggregation);
    const notes = [];
    if (rest.length > 0) notes.push(`${rest.length} smaller groups are combined into "Other".`);
    if (zeroGroups > 0) notes.push(`${zeroGroups} groups with a value of 0 are not drawn.`);
    return {
      title,
      x: columnRef(xColumn),
      y: yColumn ? columnRef(yColumn) : null,
      aggregation,
      data: slices,
      series: [{ key: "value", label: seriesLabel }],
      meta: {
        ...recordMeta(rows.length, grouped.usedRecords),
        groupCount: entries.length,
        shownSlices: shown.length,
        otherGroups: rest.length,
        zeroGroups,
        droppedGroups,
        total,
        limit,
      },
      notes,
    };
  }
}
