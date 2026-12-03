import { chartError } from "../../utils/chartErrors.js";

// STRATEGY PATTERN, second hierarchy (decision D6, D60): the abstract chart strategy.
//
// A chart is built from the same real rows as the analysis, but the user chooses columns,
// aggregation and options per request. That is why charts have their own strategy family
// instead of being AnalysisStrategy objects (those take no options and run once per
// analysis). Each concrete strategy (Bar, Pie, Line, Histogram, Scatter) owns the rules and
// the calculation of ONE chart type; ChartBuilder picks the right one by `type`.
//
// JavaScript has no abstract classes, so "abstract" is simulated (same as AnalysisStrategy).
export class ChartStrategy {
  constructor() {
    if (new.target === ChartStrategy) {
      throw new TypeError("ChartStrategy is abstract and cannot be created directly.");
    }
  }

  /** The chart type this strategy builds, e.g. "bar". Matches the `type` request parameter. */
  get type() {
    throw new Error(`${this.constructor.name} must implement the "type" getter.`);
  }

  /**
   * Validates the request against the column types, then calculates the chart.
   * @param {{columns: Array, rows: Array<Array>}} context  real columns (with types) and rows
   * @param {object} request  normalized by parseChartQuery()
   * @returns {{title, x, y, aggregation, data, series, meta, notes}} plain JSON-safe object
   * @throws {AppError} INVALID_CHART_REQUEST when the selection is not valid or has no data
   */
  build() {
    throw new Error(`${this.constructor.name} must implement build(context, request).`);
  }
}

// ---- helpers shared by the concrete strategies ----

const TYPE_WORDS = {
  numeric: "numeric",
  categorical: "category",
  boolean: "true/false",
  date: "date",
  identifier: "identifier",
};

/** The column reference returned to the client. */
export const columnRef = (column) => ({ index: column.index, name: column.name, type: column.type });

/**
 * Finds a column by index and checks that its type can play the requested role.
 * @param role  "X" or "Y"; used in the message
 * @param allowed  allowed column types
 */
export function pickColumn(columns, index, role, chartLabel, allowed) {
  const column = columns.find((candidate) => candidate.index === index);
  if (!column) {
    throw chartError(`Column ${index} does not exist. This dataset has ${columns.length} columns.`);
  }
  if (column.type === null) {
    throw chartError(`"${column.name}" has no values, so it cannot be charted.`);
  }
  if (column.type === "identifier") {
    throw chartError(
      `"${column.name}" looks like an identifier (an ID, code or phone number), so it is not used as a measure or a group. Choose another column.`,
    );
  }
  if (!allowed.includes(column.type)) {
    const wanted = allowed.map((type) => TYPE_WORDS[type]).join(" or ");
    throw chartError(
      `${role} for a ${chartLabel} must be a ${wanted} column, but "${column.name}" is a ${TYPE_WORDS[column.type] ?? column.type} column.`,
    );
  }
  return column;
}

/** Counts of rows used and skipped, in the shape every chart returns in `meta`. */
export const recordMeta = (totalRecords, usedRecords) => ({
  totalRecords,
  usedRecords,
  skippedMissing: totalRecords - usedRecords,
});

/** Sorts [label, value] style entries: highest value first, ties by label. */
export function byValueDescending(a, b, compareLabelsFn) {
  return b.value - a.value || compareLabelsFn(a.label, b.label);
}
