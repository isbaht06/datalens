import { quantileSorted, sum } from "./statisticsMath.js";

// ONE aggregation policy for the trend, pattern and chart code (decision D57).
//   count   number of records in the group (needs no numeric column)
//   sum     total of the valid numbers          mean    sum / n
//   median  linear-interpolation median          min / max
// Missing and non-numeric cells never enter an aggregate: callers pass valid numbers only.

export const AGGREGATIONS = Object.freeze(["count", "sum", "mean", "median", "min", "max"]);
/** Aggregations that need a numeric column. */
export const MEASURE_AGGREGATIONS = Object.freeze(["sum", "mean", "median", "min", "max"]);

/**
 * @param {number[]} numbers  finite numbers (at least one)
 * @param {string} aggregation  one of AGGREGATIONS
 * @returns {number|null} the result, or null when it would not be a finite number
 *   (for example a sum that overflows), so no NaN or Infinity ever reaches a result.
 */
export function aggregate(numbers, aggregation) {
  if (numbers.length === 0) return null;
  let result;
  switch (aggregation) {
    case "count":
      result = numbers.length;
      break;
    case "sum":
      result = sum(numbers);
      break;
    case "mean":
      result = sum(numbers) / numbers.length;
      break;
    case "median":
      result = quantileSorted([...numbers].sort((a, b) => a - b), 0.5);
      break;
    case "min":
      result = numbers.reduce((lowest, value) => (value < lowest ? value : lowest));
      break;
    case "max":
      result = numbers.reduce((highest, value) => (value > highest ? value : highest));
      break;
    default:
      throw new Error(`Unknown aggregation: ${aggregation}`);
  }
  return Number.isFinite(result) ? result : null;
}

/** Human label used in titles and legends, e.g. "Sum of Revenue". */
export function aggregationLabel(aggregation) {
  return { count: "Count", sum: "Sum", mean: "Average", median: "Median", min: "Minimum", max: "Maximum" }[aggregation];
}
