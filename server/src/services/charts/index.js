import { BarChartStrategy } from "./BarChartStrategy.js";
import { ChartBuilder } from "./ChartBuilder.js";
import { HistogramChartStrategy } from "./HistogramChartStrategy.js";
import { LineChartStrategy } from "./LineChartStrategy.js";
import { PieChartStrategy } from "./PieChartStrategy.js";
import { ScatterChartStrategy } from "./ScatterChartStrategy.js";

/** The builder used by the app: one strategy per chart type (Day 7). */
export function createDefaultChartBuilder() {
  return new ChartBuilder([
    new BarChartStrategy(),
    new LineChartStrategy(),
    new PieChartStrategy(),
    new HistogramChartStrategy(),
    new ScatterChartStrategy(),
  ]);
}
