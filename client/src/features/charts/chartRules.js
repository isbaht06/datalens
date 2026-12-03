// Which charts are possible for which columns, and how a user selection becomes a request.
// Plain functions (tested with node --test). These rules MIRROR the server's chart strategies
// (server/src/services/charts) so invalid choices are explained or disabled before a request is
// sent; the server stays the authority and re-checks everything.

export const CHART_TYPES = [
  { id: "bar", label: "Bar" },
  { id: "line", label: "Line" },
  { id: "pie", label: "Pie / donut" },
  { id: "histogram", label: "Histogram" },
  { id: "scatter", label: "Scatter" },
];

export const AGGREGATION_LABELS = {
  count: "Count of records",
  sum: "Sum",
  mean: "Average",
  median: "Median",
  min: "Minimum",
  max: "Maximum",
};

export const GRANULARITY_OPTIONS = [
  { id: "auto", label: "Automatic" },
  { id: "day", label: "Day" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
];

export const BIN_RANGE = { min: 5, max: 30 };
export const LIMIT_RANGES = {
  bar: { min: 1, max: 25, default: 10 },
  pie: { min: 2, max: 12, default: 8 },
};

const MEASURE_AGGREGATIONS = ["sum", "mean", "median", "min", "max"];
const GROUP_TYPES = ["categorical", "boolean"];

// x: accepted column types; y: "none" | "optional" | "required" (always a numeric column).
const RULES = {
  bar: { x: GROUP_TYPES, y: "optional" },
  pie: { x: GROUP_TYPES, y: "optional" },
  line: { x: ["date"], y: "optional" },
  histogram: { x: ["numeric"], y: "none" },
  scatter: { x: ["numeric"], y: "required" },
};

const isNumeric = (column) => column.type === "numeric";

/** Columns a chart can use at all: identifiers and all-missing columns are never charted. */
export function chartableColumns(columns) {
  return (columns ?? []).filter((column) => column.type && column.type !== "identifier");
}

/** What the user may pick for this chart type. */
export function optionsFor(type, columns) {
  const usable = chartableColumns(columns);
  const rule = RULES[type];
  return {
    xOptions: usable.filter((column) => rule.x.includes(column.type)),
    yOptions: rule.y === "none" ? [] : usable.filter(isNumeric),
    yMode: rule.y,
  };
}

/** Why a chart type cannot be used with this dataset, or null when it can. */
export function unsupportedReason(type, columns) {
  const { xOptions, yOptions } = optionsFor(type, columns);
  if (xOptions.length === 0) {
    return {
      bar: "A bar chart groups rows by a category (text or true/false) column, and this dataset has none.",
      pie: "A pie chart splits a total by a category (text or true/false) column, and this dataset has none.",
      line: "A line chart needs a date column, and this dataset has none. Dates must be written like 2024-03-15.",
      histogram: "A histogram needs a numeric column, and this dataset has none.",
      scatter: "A scatter chart needs two numeric columns, and this dataset has none.",
    }[type];
  }
  if (type === "scatter" && yOptions.length < 2) {
    return "A scatter chart needs two different numeric columns, and this dataset has only one.";
  }
  return null;
}

/** Aggregations allowed for this chart type, depending on whether a Y column is chosen. */
export function aggregationsFor(type, hasY) {
  if (type === "histogram" || type === "scatter") return [];
  if (!hasY) return ["count"];
  return type === "pie" ? ["sum"] : MEASURE_AGGREGATIONS;
}

/** A valid starting selection for a chart type, or null when the type is unsupported. */
export function defaultSelection(type, columns) {
  if (unsupportedReason(type, columns)) return null;
  const { xOptions, yOptions, yMode } = optionsFor(type, columns);
  const x = xOptions[0].index;
  const y = yMode === "required" ? (yOptions.find((column) => column.index !== x)?.index ?? null) : null;
  return {
    type,
    x,
    y,
    aggregation: aggregationsFor(type, y !== null)[0] ?? null,
    bins: null, // null = automatic (Sturges' rule on the server)
    granularity: "auto",
    limit: LIMIT_RANGES[type]?.default ?? null,
  };
}

/** The first chart type that works for this dataset (used for the initial view). */
export function firstSupportedType(columns) {
  return CHART_TYPES.find((chart) => !unsupportedReason(chart.id, columns))?.id ?? null;
}

/** Switches the chart type and keeps the previous columns where they are still valid. */
export function changeType(selection, type, columns) {
  const fresh = defaultSelection(type, columns);
  if (!fresh) return null;
  const { xOptions, yOptions, yMode } = optionsFor(type, columns);
  const x = xOptions.some((column) => column.index === selection.x) ? selection.x : fresh.x;
  let y = fresh.y;
  if (yMode !== "none" && selection.y !== null && yOptions.some((column) => column.index === selection.y) && selection.y !== x) {
    y = selection.y;
  }
  // A scatter chart always needs a Y that differs from the (possibly kept) X.
  if (yMode === "required" && (y === null || y === x)) {
    y = yOptions.find((column) => column.index !== x)?.index ?? null;
  }
  const allowed = aggregationsFor(type, y !== null);
  const aggregation = allowed.includes(selection.aggregation) ? selection.aggregation : (allowed[0] ?? null);
  return { ...fresh, x, y, aggregation };
}

/** Changes the X column; for a scatter chart X and Y must stay different. */
export function changeX(selection, x, columns) {
  const next = { ...selection, x };
  if (selection.type === "scatter" && selection.y === x) {
    next.y = optionsFor("scatter", columns).yOptions.find((column) => column.index !== x)?.index ?? null;
  }
  return next;
}

/** Changes the Y column (null = count records) and repairs the aggregation. */
export function changeY(selection, y) {
  const allowed = aggregationsFor(selection.type, y !== null);
  const aggregation = allowed.includes(selection.aggregation) ? selection.aggregation : (allowed[0] ?? null);
  return { ...selection, y, aggregation };
}

/** Problems with a selection, as readable sentences. An empty list means it can be sent. */
export function validateSelection(selection, columns) {
  const problems = [];
  if (!selection) return ["Choose a chart type."];
  const { xOptions, yOptions, yMode } = optionsFor(selection.type, columns);
  if (selection.x === null || !xOptions.some((column) => column.index === selection.x)) {
    problems.push("Choose a valid X column for this chart type.");
  }
  if (yMode === "required" && selection.y === null) problems.push("Choose a numeric Y column.");
  if (selection.y !== null) {
    if (yMode === "none") problems.push("This chart type uses one column only.");
    else if (!yOptions.some((column) => column.index === selection.y)) problems.push("The Y column must be numeric.");
    else if (selection.y === selection.x) problems.push("X and Y must be different columns.");
  }
  const allowed = aggregationsFor(selection.type, selection.y !== null);
  if (allowed.length > 0 && !allowed.includes(selection.aggregation)) {
    problems.push("Choose an aggregation that fits the selected columns.");
  }
  const range = LIMIT_RANGES[selection.type];
  if (range && (!Number.isInteger(selection.limit) || selection.limit < range.min || selection.limit > range.max)) {
    problems.push(`Show between ${range.min} and ${range.max} ${selection.type === "pie" ? "slices" : "bars"}.`);
  }
  if (selection.type === "histogram" && selection.bins !== null) {
    if (!Number.isInteger(selection.bins) || selection.bins < BIN_RANGE.min || selection.bins > BIN_RANGE.max) {
      problems.push(`Use between ${BIN_RANGE.min} and ${BIN_RANGE.max} bins.`);
    }
  }
  return problems;
}

/** The query parameters for GET /api/datasets/:id/charts (only those that apply to the type). */
export function buildChartParams(selection) {
  const params = { type: selection.type, x: selection.x };
  if (selection.y !== null) params.y = selection.y;
  if (aggregationsFor(selection.type, selection.y !== null).length > 0) params.agg = selection.aggregation;
  if (selection.type === "histogram" && selection.bins !== null) params.bins = selection.bins;
  if (selection.type === "line") params.granularity = selection.granularity;
  if (LIMIT_RANGES[selection.type]) params.limit = selection.limit;
  return params;
}

/** A stable text key of a request: when it changes, the chart is loaded again. */
export function requestKey(params) {
  return JSON.stringify(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)));
}
