import { AGGREGATIONS, aggregate } from "../../analysis/aggregation.js";
import { readNumber } from "../../analysis/cellValues.js";
import { isNumericMeasure } from "../../profiling/inferColumnTypes.js";
import { BAR_DEFAULT_LIMIT, BAR_MAX_LIMIT } from "../../charts/BarChartStrategy.js";
import { ToolInputError, findColumnByName, listNames } from "./columnLookup.js";

// Tool "aggregate": a number the saved analysis does not contain, calculated by SERVER code.
//   - with groupBy: the existing bar-chart strategy (Day 7) does the grouping and aggregation,
//     so the answer equals what the Visualizations tab would draw;
//   - without groupBy: one value over the whole column with the same aggregate() helper.
// Missing and non-numeric cells are skipped and counted, never treated as 0.

export const AGGREGATE_DECLARATION = {
  name: "aggregate",
  description:
    "Calculate sum, average (mean), median, minimum, maximum or a record count over the REAL rows, " +
    "either overall or split by a category column. Use it when the answer needs a number that is not in the dataset context.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      aggregation: { type: "string", enum: [...AGGREGATIONS], description: "What to calculate. Use count to count records." },
      measure: {
        type: "string",
        description: "Exact name of a numeric column. Required for sum, mean, median, min and max; leave out for count.",
      },
      groupBy: {
        type: "string",
        description: "Exact name of a category or true/false column to split the result by. Leave out for one overall value.",
      },
      top: {
        type: "integer",
        minimum: 1,
        maximum: BAR_MAX_LIMIT,
        description: `With groupBy: how many groups to return, highest value first (default ${BAR_DEFAULT_LIMIT}).`,
      },
    },
    required: ["aggregation"],
  },
};

// Uses the same chart strategy as the Visualizations tab for grouped aggregates.
function aggregateByGroup(args, { columns, rows }, { chartBuilder }, aggregation, measure) {
  const group = findColumnByName(columns, args.groupBy, "groupBy column");
  const chart = chartBuilder.build(
    {
      type: "bar",
      x: group.index,
      y: measure ? measure.index : null,
      aggregation: measure ? aggregation : null,
      bins: null,
      granularity: null,
      limit: args.top ?? null,
    },
    { columns, rows },
  );
  return {
    aggregation: chart.aggregation,
    measure: measure?.name ?? null,
    groupBy: group.name,
    groups: chart.data,
    groupCount: chart.meta.groupCount,
    omittedGroups: chart.meta.omittedGroups,
    usedRecords: chart.meta.usedRecords,
    skippedMissing: chart.meta.skippedMissing,
  };
}

// Calculates the scalar result without constructing a chart.
function aggregateOverall(rows, aggregation, measure) {
  if (!measure) {
    return { aggregation: "count", measure: null, groupBy: null, value: rows.length, usedRecords: rows.length, skippedMissing: 0 };
  }
  const numbers = [];
  for (const row of rows) {
    const value = readNumber(row[measure.index]);
    if (value !== null) numbers.push(value);
  }
  if (numbers.length === 0) throw new ToolInputError(`"${measure.name}" has no valid numbers to calculate.`);
  const value = aggregate(numbers, aggregation);
  if (value === null) throw new ToolInputError(`The ${aggregation} of "${measure.name}" is too large to calculate.`);
  return {
    aggregation,
    measure: measure.name,
    groupBy: null,
    value,
    usedRecords: numbers.length,
    skippedMissing: rows.length - numbers.length,
  };
}

/**
 * @param {object} args  arguments from Gemini
 * @param {{columns: object[], rows: Array[]}} dataset
 * @param {{chartBuilder: {build: Function}}} deps  the Day 7 ChartBuilder
 * @returns {object} a JSON-safe result
 * @throws ToolInputError / INVALID_CHART_REQUEST (the message is sent back to Gemini)
 */
export function runAggregate(args, { columns, rows }, { chartBuilder }) {
  const aggregation = args?.aggregation;
  if (!AGGREGATIONS.includes(aggregation)) {
    throw new ToolInputError(`"aggregation" must be one of: ${AGGREGATIONS.join(", ")}.`);
  }
  const hasMeasure = typeof args.measure === "string" && args.measure.trim() !== "";
  const hasGroup = typeof args.groupBy === "string" && args.groupBy.trim() !== "";

  if (aggregation === "count" && hasMeasure) {
    throw new ToolInputError('"count" counts records and does not use a measure. Leave "measure" out.');
  }
  if (aggregation !== "count" && !hasMeasure) {
    throw new ToolInputError(`"${aggregation}" needs a numeric "measure" column.`);
  }

  let measure = null;
  if (hasMeasure) {
    measure = findColumnByName(columns, args.measure, "measure column");
    if (!isNumericMeasure(measure)) {
      const numeric = columns.filter(isNumericMeasure);
      throw new ToolInputError(
        `"${measure.name}" is not a numeric column (it is ${measure.type ?? "empty"}). ` +
          `Numeric columns: ${numeric.length > 0 ? listNames(numeric) : "none"}.`,
      );
    }
  }

  if (hasGroup) {
    return aggregateByGroup(args, { columns, rows }, { chartBuilder }, aggregation, measure);
  }
  return aggregateOverall(rows, aggregation, measure);
}
