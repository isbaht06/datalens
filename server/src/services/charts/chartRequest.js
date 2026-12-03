import { AGGREGATIONS } from "../analysis/aggregation.js";
import { chartError } from "../../utils/chartErrors.js";
import { MAX_BINS, MIN_BINS } from "./HistogramChartStrategy.js";

// Turns the query string of GET /api/datasets/:id/charts into a normalized request.
//   type         bar | line | pie | histogram | scatter            (required)
//   x            column index of the X column                      (required)
//   y            column index of the Y column                      (optional)
//   agg          count | sum | mean | median | min | max           (optional)
//   bins         5-30, histogram only                              (optional)
//   granularity  auto | day | month | year, line only              (optional)
//   limit        number of bars or slices, bar and pie only        (optional)
// Columns are chosen by INDEX (stable, unique) as in every dataset endpoint. Only plain digits
// are accepted for numbers, and each parameter may appear once. Parameters that do not apply to
// the chart type are ignored. Whether the columns suit the type is checked by the strategy.

export const CHART_TYPES = Object.freeze(["bar", "line", "pie", "histogram", "scatter"]);
const GRANULARITY_VALUES = ["auto", "day", "month", "year"];

function single(query, name) {
  const value = query[name];
  if (value === undefined || value === "") return null;
  if (typeof value === "number") return String(value); // HTTP always sends text; numbers help callers/tests
  if (Array.isArray(value) || typeof value !== "string") {
    throw chartError(`Send "${name}" once.`);
  }
  return value.trim();
}

function integer(query, name, { max }) {
  const text = single(query, name);
  if (text === null) return null;
  if (!/^\d{1,6}$/.test(text)) throw chartError(`"${name}" must be a whole number.`);
  const value = Number(text);
  if (value > max) throw chartError(`"${name}" is too large.`);
  return value;
}

export function parseChartQuery(query = {}) {
  const type = single(query, "type");
  if (type === null) throw chartError(`Choose a chart type: ${CHART_TYPES.join(", ")}.`);
  if (!CHART_TYPES.includes(type)) {
    throw chartError(`Unknown chart type "${type}". Use one of: ${CHART_TYPES.join(", ")}.`);
  }

  const x = integer(query, "x", { max: 100000 });
  if (x === null) throw chartError(`Choose the X column ("x" is required).`);

  const aggregation = single(query, "agg");
  if (aggregation !== null && !AGGREGATIONS.includes(aggregation)) {
    throw chartError(`Unknown aggregation "${aggregation}". Use one of: ${AGGREGATIONS.join(", ")}.`);
  }

  const bins = integer(query, "bins", { max: 1000 });
  if (bins !== null && (bins < MIN_BINS || bins > MAX_BINS)) {
    throw chartError(`"bins" must be between ${MIN_BINS} and ${MAX_BINS}.`);
  }

  const granularity = single(query, "granularity");
  if (granularity !== null && !GRANULARITY_VALUES.includes(granularity)) {
    throw chartError(`"granularity" must be auto, day, month or year.`);
  }

  return {
    type,
    x,
    y: integer(query, "y", { max: 100000 }),
    aggregation,
    bins,
    granularity,
    limit: integer(query, "limit", { max: 1000 }),
  };
}
