import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AnalysisEngine } from "../src/services/analysis/AnalysisEngine.js";
import { createDefaultEngine } from "../src/services/analysis/index.js";
import { AnalysisStrategy } from "../src/services/analysis/strategies/AnalysisStrategy.js";
import { StatisticsStrategy } from "../src/services/analysis/strategies/StatisticsStrategy.js";

// A tiny strategy written only for this test: proves a NEW analysis needs no engine change.
class RowCountStrategy extends AnalysisStrategy {
  get key() {
    return "rowCount";
  }
  analyze({ rows }) {
    return { rows: rows.length };
  }
}

describe("Strategy pattern: AnalysisStrategy (abstract)", () => {
  test("cannot be created directly", () => {
    assert.throws(() => new AnalysisStrategy(), /abstract/);
  });

  test("a subclass that forgets key or analyze gets a clear error", () => {
    class Incomplete extends AnalysisStrategy {}
    const strategy = new Incomplete();
    assert.throws(() => strategy.key, /must implement the "key"/);
    assert.throws(() => strategy.analyze({}), /must implement analyze/);
  });

  test("StatisticsStrategy is a concrete strategy with the key 'statistics'", () => {
    const strategy = new StatisticsStrategy();
    assert.ok(strategy instanceof AnalysisStrategy);
    assert.equal(strategy.key, "statistics");
  });
});

describe("Strategy pattern: AnalysisEngine (context)", () => {
  test("runs every strategy and returns results by key", () => {
    const engine = new AnalysisEngine([new StatisticsStrategy(), new RowCountStrategy()]);
    const out = engine.run({ columns: [{ index: 0, name: "A", type: "numeric" }], rows: [[1], [2]] });
    assert.deepEqual(engine.strategyKeys, ["statistics", "rowCount"]);
    assert.equal(out.rowCount.rows, 2);
    assert.equal(out.statistics.columns[0].details.mean, 1.5);
  });

  test("rejects an empty list, a non-strategy and duplicate keys", () => {
    assert.throws(() => new AnalysisEngine([]), /at least one/);
    assert.throws(() => new AnalysisEngine([{ key: "x", analyze() {} }]), /extend AnalysisStrategy/);
    assert.throws(() => new AnalysisEngine([new RowCountStrategy(), new RowCountStrategy()]), /same key|use the key/);
  });

  test("the default engine runs the Day 5, Day 6 and Day 7 strategies", () => {
    assert.deepEqual(createDefaultEngine().strategyKeys, ["statistics", "missing", "duplicates", "outliers", "correlations", "trends", "patterns"]);
  });
});
