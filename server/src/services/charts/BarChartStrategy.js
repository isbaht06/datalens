import { AGGREGATIONS } from "../analysis/aggregation.js";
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

// Bar chart: one bar per category (or true/false) value.
//   X  category or boolean column
//   Y  optional numeric column; empty = count the records per group
//   aggregation  count (no Y) or sum / mean / median / min / max (with Y), default sum
//   limit  how many bars to show, 1-25, default 10. Bars are sorted by value, highest first;
//          the hidden groups are reported in meta.omittedGroups (never silently dropped).
export const BAR_DEFAULT_LIMIT = 10;
export const BAR_MAX_LIMIT = 25;

export class BarChartStrategy extends ChartStrategy {
  get type() {
    return "bar";
  }

  build({ columns, rows }, request) {
    const xColumn = pickColumn(columns, request.x, "X", "bar chart", ["categorical", "boolean"]);
    const yColumn =
      request.y === null ? null : pickColumn(columns, request.y, "Y", "bar chart", ["numeric"]);
    const aggregation = resolveGroupedAggregation({
      yColumn,
      aggregation: request.aggregation,
      allowed: AGGREGATIONS.filter((name) => name !== "count"),
      chartLabel: "bar chart",
    });
    const limit = request.limit ?? BAR_DEFAULT_LIMIT;
    if (limit < 1 || limit > BAR_MAX_LIMIT) {
      throw chartError(`A bar chart can show 1 to ${BAR_MAX_LIMIT} bars. Choose a number in that range.`);
    }

    const grouped = groupRows(rows, xColumn, yColumn);
    const { entries, droppedGroups } = summarizeGroups(grouped, yColumn, aggregation);
    if (entries.length === 0) throw chartError(NO_ROWS_MESSAGE(xColumn, yColumn));

    entries.sort((a, b) => byValueDescending(a, b, compareLabels));
    const shown = entries.slice(0, limit);
    const { title, seriesLabel } = groupedLabels(xColumn, yColumn, aggregation);
    const omittedGroups = entries.length - shown.length;
    return {
      title,
      x: columnRef(xColumn),
      y: yColumn ? columnRef(yColumn) : null,
      aggregation,
      data: shown,
      series: [{ key: "value", label: seriesLabel }],
      meta: {
        ...recordMeta(rows.length, grouped.usedRecords),
        groupCount: entries.length,
        shownGroups: shown.length,
        omittedGroups,
        droppedGroups,
        limit,
      },
      notes: omittedGroups > 0 ? [`Showing the top ${shown.length} of ${entries.length} groups by value.`] : [],
    };
  }
}
