import { readNumber } from "../analysis/cellValues.js";
import { summarizeNumbers } from "../analysis/statisticsMath.js";
import { chartError } from "../../utils/chartErrors.js";
import { ChartStrategy, columnRef, pickColumn, recordMeta } from "./ChartStrategy.js";

// Histogram: how the values of ONE numeric column are distributed.
//   X  numeric column (Y is not used);  bins  5-30, default by Sturges' rule
// Sturges' rule: bins = ceil(log2(n) + 1), kept between 5 and 30.
// Bins are equal width between the minimum and the maximum; a value equal to a bin edge
// belongs to the bin that starts there, and the maximum belongs to the LAST bin, so every
// valid value is counted exactly once (the counts add up to meta.usedRecords).
// A constant column (no spread) and fewer than 2 valid values are rejected with a message.
export const MIN_BINS = 5;
export const MAX_BINS = 30;

export const sturgesBins = (n) => Math.min(MAX_BINS, Math.max(MIN_BINS, Math.ceil(Math.log2(n) + 1)));

export class HistogramChartStrategy extends ChartStrategy {
  get type() {
    return "histogram";
  }

  build({ columns, rows }, request) {
    const xColumn = pickColumn(columns, request.x, "X", "histogram", ["numeric"]);
    if (request.y !== null) throw chartError(`A histogram uses one column. Leave the Y column empty.`);

    const values = [];
    for (const row of rows) {
      const value = readNumber(row[xColumn.index]);
      if (value !== null) values.push(value);
    }
    if (values.length < 2) {
      throw chartError(`"${xColumn.name}" needs at least 2 valid numbers for a histogram.`);
    }
    const summary = summarizeNumbers(values);
    if (summary.min === summary.max) {
      throw chartError(`Every value of "${xColumn.name}" is ${summary.min}, so there is no distribution to show.`);
    }

    const binCount = request.bins ?? sturgesBins(values.length);
    if (binCount < MIN_BINS || binCount > MAX_BINS) {
      throw chartError(`A histogram can use ${MIN_BINS} to ${MAX_BINS} bins. Choose a number in that range.`);
    }
    const width = (summary.max - summary.min) / binCount;
    if (!Number.isFinite(width) || width <= 0) {
      throw chartError(`The values of "${xColumn.name}" are too large to build a histogram.`);
    }

    const counts = new Array(binCount).fill(0);
    for (const value of values) {
      counts[Math.min(binCount - 1, Math.floor((value - summary.min) / width))] += 1;
    }
    const data = counts.map((count, i) => ({
      binStart: summary.min + i * width,
      binEnd: i === binCount - 1 ? summary.max : summary.min + (i + 1) * width,
      count,
    }));

    return {
      title: `Distribution of ${xColumn.name}`,
      x: columnRef(xColumn),
      y: null,
      aggregation: "count",
      data,
      series: [{ key: "count", label: "Records" }],
      meta: {
        ...recordMeta(rows.length, values.length),
        min: summary.min,
        max: summary.max,
        mean: summary.mean,
        median: summary.median,
        binCount,
        binWidth: width,
        binMode: request.bins === null ? "auto" : "manual",
        binRule: request.bins === null ? "sturges" : "manual",
      },
      notes: [],
    };
  }
}
