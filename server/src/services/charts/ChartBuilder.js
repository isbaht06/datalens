import { chartError } from "../../utils/chartErrors.js";
import { ChartStrategy } from "./ChartStrategy.js";

// STRATEGY PATTERN: the context for chart strategies. It holds one strategy per chart type and
// forwards a request to the matching one. It never looks inside a chart, so adding a chart
// type means adding a class and registering it, not changing the builder.
export class ChartBuilder {
  /** @param {ChartStrategy[]} strategies  at least one, each with a different type */
  constructor(strategies) {
    if (!Array.isArray(strategies) || strategies.length === 0) {
      throw new Error("ChartBuilder needs at least one strategy.");
    }
    this.strategies = new Map();
    for (const strategy of strategies) {
      if (!(strategy instanceof ChartStrategy)) {
        throw new TypeError("Every strategy must extend ChartStrategy.");
      }
      if (this.strategies.has(strategy.type)) {
        throw new Error(`Two strategies use the chart type "${strategy.type}".`);
      }
      this.strategies.set(strategy.type, strategy);
    }
  }

  /** Chart types this builder supports, in registration order. */
  get types() {
    return [...this.strategies.keys()];
  }

  /**
   * @param {object} request  normalized request (see parseChartQuery)
   * @param {{columns: Array, rows: Array<Array>}} context
   * @returns the chart: { chartType, title, x, y, aggregation, data, series, meta, notes }
   */
  build(request, context) {
    const strategy = this.strategies.get(request.type);
    if (!strategy) {
      throw chartError(`Unknown chart type "${request.type}". Use one of: ${this.types.join(", ")}.`);
    }
    return { chartType: strategy.type, ...strategy.build(context, request) };
  }
}
