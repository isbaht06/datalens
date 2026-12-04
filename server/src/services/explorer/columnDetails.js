import { compareLabels } from "../analysis/cellValues.js";
import { StatisticsStrategy } from "../analysis/strategies/StatisticsStrategy.js";
import { isMissingValue } from "../../utils/missingValues.js";

// Column details for the Data Explorer's Column Explorer tab (Day 8). It REUSES
// StatisticsStrategy (Day 5, the same class the Analysis tab runs), so counts, means and top
// values here can never disagree with the Analysis page, and no saved analysis is needed:
// nothing is stored, this is a calculation on the real rows.
//
// The only addition is `filterValues`: every distinct (trimmed) value of a categorical column
// that has at most MAX_FILTER_VALUES of them, so the filter box can offer a real dropdown.
// Above that limit it is null and the filter uses "contains" text instead.

export const MAX_FILTER_VALUES = 50;

function distinctValues(rows, index) {
  const seen = new Set();
  for (const row of rows) {
    const cell = row[index];
    if (isMissingValue(cell)) continue;
    seen.add(String(cell).trim());
    if (seen.size > MAX_FILTER_VALUES) return null; // too many for a dropdown: stop early
  }
  return [...seen].sort(compareLabels);
}

/**
 * @param {{columns: Array<{index:number,name:string,type:string|null}>, rows: Array[]}} dataset
 * @returns {{rowCount: number, columnCount: number, columns: object[]}}
 */
export function buildColumnDetails({ columns, rows }) {
  const statistics = new StatisticsStrategy().analyze({ columns, rows });
  return {
    ...statistics,
    columns: statistics.columns.map((summary) => ({
      ...summary,
      filterValues: summary.type === "categorical" ? distinctValues(rows, summary.index) : null,
    })),
  };
}
