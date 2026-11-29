// STRATEGY PATTERN (decision D6): the abstract strategy.
//
// Every analysis algorithm (statistics now; missing values, duplicates, outliers,
// correlation, trends and category patterns on Days 6 and 7) extends this class and
// implements the same two members. AnalysisEngine runs any list of strategies without
// knowing what they calculate, so a new analysis is a new class, not a change to the engine.
//
// JavaScript has no abstract classes, so "abstract" is simulated: the base class cannot be
// created directly and its members throw if a subclass forgets to override them.
export class AnalysisStrategy {
  constructor() {
    if (new.target === AnalysisStrategy) {
      throw new TypeError("AnalysisStrategy is abstract and cannot be created directly.");
    }
  }

  /** Short unique name; becomes the key of this strategy's entry in AnalysisResult.results. */
  get key() {
    throw new Error(`${this.constructor.name} must implement the "key" getter.`);
  }

  /**
   * Runs the analysis.
   * @param {{columns: Array<{index: number, name: string, type: string|null}>, rows: Array<Array>}} context
   *   columns carry the detected type (D44); rows are the raw parsed rows, read by column.index.
   * @returns {object} plain, JSON-safe result (no NaN, no Infinity, no Dates)
   */
  analyze() {
    throw new Error(`${this.constructor.name} must implement analyze(context).`);
  }
}
