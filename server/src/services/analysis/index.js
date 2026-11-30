import { AnalysisEngine } from "./AnalysisEngine.js";
import { DuplicateRowsStrategy } from "./strategies/DuplicateRowsStrategy.js";
import { MissingValuesStrategy } from "./strategies/MissingValuesStrategy.js";
import { OutlierIqrStrategy } from "./strategies/OutlierIqrStrategy.js";
import { StatisticsStrategy } from "./strategies/StatisticsStrategy.js";

/**
 * The engine used by the app. Day 7 adds its strategies to this list
 * (Correlation, Trend, CategoryPattern); nothing else changes.
 */
export function createDefaultEngine() {
  return new AnalysisEngine([
    new StatisticsStrategy(), // Day 5
    new MissingValuesStrategy(), // Day 6
    new DuplicateRowsStrategy(),
    new OutlierIqrStrategy(),
  ]);
}
