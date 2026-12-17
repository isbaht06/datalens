import { AnalysisStrategy } from "./strategies/AnalysisStrategy.js";

//execute registered strategies
// STRATEGY PATTERN: the context. It holds a list of strategies and runs each one on the
// same data. It never looks inside a result, so it does not change when strategies are added.
export class AnalysisEngine {
  /** @param {AnalysisStrategy[]} strategies  at least one, each with a different key */
  constructor(strategies) {
    if (!Array.isArray(strategies) || strategies.length === 0) {
      throw new Error("AnalysisEngine needs at least one strategy.");
    }
    const keys = new Set();
    for (const strategy of strategies) {
      if (!(strategy instanceof AnalysisStrategy)) {
        throw new TypeError("Every strategy must extend AnalysisStrategy.");
      }
      if (keys.has(strategy.key)) {
        throw new Error(`Two strategies use the key "${strategy.key}".`);
      }
      keys.add(strategy.key);
    }
    this.strategies = [...strategies];
  }

  /** Keys of the registered strategies, in run order. */
  get strategyKeys() {
    return this.strategies.map((strategy) => strategy.key);
  }

  /** Runs every strategy on the same context and returns { [key]: result }. */
  run(context) {
    const results = {};
    for (const strategy of this.strategies) {
      results[strategy.key] = strategy.analyze(context);
    }
    return results;
  }
}
