import { readNumber } from "../analysis/cellValues.js";
import { MIN_PAIRS, correlationStrength, pearson } from "../analysis/patternMath.js";
import { chartError } from "../../utils/chartErrors.js";
import { ChartStrategy, columnRef, pickColumn, recordMeta } from "./ChartStrategy.js";

// Scatter chart: two numeric columns, one point per row that has BOTH values.
//   X and Y  two different numeric columns
// At most 1,000 points are drawn. A larger set is thinned deterministically (every k-th pair,
// k = ceil(pairs / 1000)) and meta.sampled says so. The correlation shown with the chart is
// Pearson r over ALL complete pairs, calculated by the same function as the Correlation tab,
// so the two always agree.
export const MAX_POINTS = 1000;

export class ScatterChartStrategy extends ChartStrategy {
  get type() {
    return "scatter";
  }

  build({ columns, rows }, request) {
    const xColumn = pickColumn(columns, request.x, "X", "scatter chart", ["numeric"]);
    if (request.y === null) throw chartError(`A scatter chart needs a numeric Y column as well as X.`);
    const yColumn = pickColumn(columns, request.y, "Y", "scatter chart", ["numeric"]);
    if (xColumn.index === yColumn.index) {
      throw chartError(`Choose two different columns: X and Y are both "${xColumn.name}".`);
    }

    const pairs = [];
    rows.forEach((row, rowIndex) => {
      const x = readNumber(row[xColumn.index]);
      const y = readNumber(row[yColumn.index]);
      if (x !== null && y !== null) pairs.push({ x, y, rowNumber: rowIndex + 1 });
    });
    if (pairs.length < 2) {
      throw chartError(`Fewer than 2 rows have a value in both "${xColumn.name}" and "${yColumn.name}", so there is nothing to plot.`);
    }

    const result = pearson(pairs.map((pair) => pair.x), pairs.map((pair) => pair.y));
    const correlation =
      result.status === "ok"
        ? { status: "analyzed", r: result.r, n: pairs.length, strength: correlationStrength(result.r) }
        : { status: "skipped", reason: result.reason, n: pairs.length, minPairs: MIN_PAIRS };

    const step = Math.ceil(pairs.length / MAX_POINTS);
    const plotted = step === 1 ? pairs : pairs.filter((_, i) => i % step === 0);
    return {
      title: `${yColumn.name} vs ${xColumn.name}`,
      x: columnRef(xColumn),
      y: columnRef(yColumn),
      aggregation: null,
      data: plotted,
      series: [{ key: "points", label: `${yColumn.name} vs ${xColumn.name}` }],
      meta: {
        ...recordMeta(rows.length, pairs.length),
        pairCount: pairs.length,
        plottedCount: plotted.length,
        sampled: step > 1,
        sampleStep: step,
        correlation,
      },
      notes: step > 1 ? [`Showing ${plotted.length} of ${pairs.length} points (every ${step}th row) to keep the chart readable.`] : [],
    };
  }
}
