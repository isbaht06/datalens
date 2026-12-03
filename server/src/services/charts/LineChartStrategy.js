import { aggregationLabel } from "../analysis/aggregation.js";
import { GRANULARITIES, MAX_POPULATED_PERIODS, buildTimeSeries, resolveGranularity } from "../analysis/timeSeries.js";
import { chartError } from "../../utils/chartErrors.js";
import { ChartStrategy, columnRef, pickColumn, recordMeta } from "./ChartStrategy.js";

// Line chart: a value over calendar time.
//   X  date column;  Y  optional numeric column (empty = count the records per period)
//   aggregation  count (no Y) or sum / mean / median / min / max (with Y), default sum
//   granularity  auto (default), day, month or year; auto is chosen from the date span
// Uses the same time-series code as the trend analysis (analysis/timeSeries.js), so a trend
// of "Average of X" and a line chart with aggregation "mean" show identical values.
// Periods without data are returned as gaps (value null), never as zero.
export class LineChartStrategy extends ChartStrategy {
  get type() {
    return "line";
  }

  build({ columns, rows }, request) {
    const xColumn = pickColumn(columns, request.x, "X", "line chart", ["date"]);
    const yColumn = request.y === null ? null : pickColumn(columns, request.y, "Y", "line chart", ["numeric"]);

    let aggregation;
    if (!yColumn) {
      if (request.aggregation && request.aggregation !== "count") {
        throw chartError(`"${request.aggregation}" needs a numeric Y column. Choose a Y column, or use "count" to count records.`);
      }
      aggregation = "count";
    } else {
      aggregation = request.aggregation ?? "sum";
      if (aggregation === "count") {
        throw chartError(`With a Y column choose sum, average, median, minimum or maximum. To count records, leave Y empty.`);
      }
    }

    const requestedGranularity = request.granularity;
    if (requestedGranularity && requestedGranularity !== "auto" && !GRANULARITIES.includes(requestedGranularity)) {
      throw chartError(`Granularity must be auto, day, month or year.`);
    }
    const resolved = resolveGranularity(rows, xColumn, requestedGranularity);
    if (!resolved) throw chartError(`"${xColumn.name}" has no valid dates, so there is nothing to chart.`);

    const series = buildTimeSeries({
      rows,
      dateColumn: xColumn,
      valueColumn: yColumn,
      aggregation,
      granularity: resolved.granularity,
    });
    if (series.tooManyPeriods) {
      throw chartError(
        `With ${resolved.granularity} granularity the data has more than ${MAX_POPULATED_PERIODS} periods. Choose a coarser granularity (month or year).`,
      );
    }
    if (series.populatedCount === 0) {
      throw chartError(`No row has a valid date and a value in "${yColumn?.name ?? xColumn.name}", so there is nothing to chart.`);
    }
    if (series.populatedCount < 2) {
      throw chartError(
        `The data falls in a single ${resolved.granularity}, so a line has nothing to connect. Choose a finer granularity or a different column.`,
      );
    }

    const seriesLabel = yColumn ? `${aggregationLabel(aggregation)} of ${yColumn.name}` : "Records";
    const notes = [];
    if (series.emptyPeriods > 0) {
      notes.push(
        series.listsEmptyPeriods
          ? `${series.emptyPeriods} ${resolved.granularity}(s) have no data. They are shown as gaps, not as zero.`
          : `${series.emptyPeriods} ${resolved.granularity}(s) between the first and last date have no data and are not listed.`,
      );
    }
    return {
      title: yColumn ? `${seriesLabel} by ${resolved.granularity}` : `Records by ${resolved.granularity}`,
      x: columnRef(xColumn),
      y: yColumn ? columnRef(yColumn) : null,
      aggregation,
      data: series.points.map(({ period, value, count }) => ({ period, value, count })),
      series: [{ key: "value", label: seriesLabel }],
      meta: {
        ...recordMeta(rows.length, series.usedRecords),
        granularity: resolved.granularity,
        granularityMode: resolved.mode,
        periodCount: series.populatedCount,
        emptyPeriods: series.emptyPeriods,
        emptyPeriodsListed: series.listsEmptyPeriods,
        firstPeriod: series.firstPeriod,
        lastPeriod: series.lastPeriod,
      },
      notes,
    };
  }
}
