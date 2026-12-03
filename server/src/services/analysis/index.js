import { AnalysisEngine } from "./AnalysisEngine.js";
import { CategoryPatternStrategy } from "./strategies/CategoryPatternStrategy.js";
import { CorrelationStrategy } from "./strategies/CorrelationStrategy.js";
import { DuplicateRowsStrategy } from "./strategies/DuplicateRowsStrategy.js";
import { MissingValuesStrategy } from "./strategies/MissingValuesStrategy.js";
import { OutlierIqrStrategy } from "./strategies/OutlierIqrStrategy.js";
import { StatisticsStrategy } from "./strategies/StatisticsStrategy.js";
import { TrendStrategy } from "./strategies/TrendStrategy.js";

/**
 * The engine used by the app. Each day registers its strategies here; the engine itself
 * never changes (Strategy pattern, D6).
 */
export function createDefaultEngine() {
  return new AnalysisEngine([
    new StatisticsStrategy(), // Day 5
    new MissingValuesStrategy(), // Day 6
    new DuplicateRowsStrategy(),
    new OutlierIqrStrategy(),
    new CorrelationStrategy(), // Day 7
    new TrendStrategy(),
    new CategoryPatternStrategy(),
  ]);
}
