import { AnalysisEngine } from "./AnalysisEngine.js";
import { StatisticsStrategy } from "./strategies/StatisticsStrategy.js";

/**
 * The engine used by the app. Days 6 and 7 add their strategies to this list
 * (MissingValues, DuplicateRows, OutlierIqr, Correlation, Trend, CategoryPattern);
 * nothing else changes.
 */
export function createDefaultEngine() {
  return new AnalysisEngine([new StatisticsStrategy()]);
}
