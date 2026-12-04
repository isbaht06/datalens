import { parseExplorerQuery } from "../../explorer/explorerQuery.js";
import { queryRows } from "../../explorer/queryRows.js";
import { ToolInputError, findColumnByName, withoutEmpty } from "./columnLookup.js";

// Tool "count_rows": how many rows match filters and/or a search, counted by the Data Explorer
// engine (Day 8). The arguments are converted into the SAME request the Explorer API accepts and
// go through the same validation (parseExplorerQuery) and the same filtering (queryRows), so the
// count equals what the Records tab shows for those filters.

const SAMPLE_ROW_NUMBERS = 5;

export const COUNT_ROWS_DECLARATION = {
  name: "count_rows",
  description:
    "Count the REAL rows that match filters and/or a text search (all conditions must hold). " +
    "Use it for questions such as how many rows have a value, a missing cell, a date range or a number range.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      filters: {
        type: "array",
        maxItems: 10,
        description: "Conditions on columns, at most one per column.",
        items: {
          type: "object",
          properties: {
            column: { type: "string", description: "Exact column name." },
            op: {
              type: "string",
              enum: ["between", "equals", "contains", "missing", "present"],
              description:
                "numeric columns: between (use min and max, both the same number for an exact value). " +
                "date columns: between (use from and to as YYYY-MM-DD). true/false columns: equals with value true or false. " +
                "text columns: equals or contains with value. Any column: missing or present.",
            },
            value: { type: "string", description: "Text for equals/contains, or the word true/false for true/false columns." },
            min: { type: "number", description: "Lowest allowed number (inclusive)." },
            max: { type: "number", description: "Highest allowed number (inclusive)." },
            from: { type: "string", description: "First allowed date, YYYY-MM-DD (inclusive)." },
            to: { type: "string", description: "Last allowed date, YYYY-MM-DD (inclusive)." },
          },
          required: ["column", "op"],
        },
      },
      search: { type: "string", description: "Text that must appear in a cell (case-insensitive)." },
      searchColumn: { type: "string", description: "Exact column name to restrict the search to." },
      hasMissing: { type: "boolean", description: "true: only rows with at least one missing cell." },
    },
  },
};

/**
 * @param {object} args  arguments from Gemini
 * @param {{columns: object[], rows: Array[]}} dataset
 * @returns {object} a JSON-safe result
 * @throws ToolInputError / INVALID_EXPLORER_QUERY (the message is sent back to Gemini)
 */
export function runCountRows(args, { columns, rows }) {
  const rawFilters = Array.isArray(args?.filters) ? args.filters : [];
  if (args?.filters !== undefined && args?.filters !== null && !Array.isArray(args.filters)) {
    throw new ToolInputError('"filters" must be a list.');
  }

  const filters = rawFilters.map((raw) => {
    if (raw === null || typeof raw !== "object") throw new ToolInputError("Each filter must be an object.");
    const clean = withoutEmpty(raw);
    const column = findColumnByName(columns, clean.column, "filter column");
    // Gemini sends booleans as words; the Explorer wants a real true/false for true/false columns.
    if (column.type === "boolean" && clean.op === "equals" && typeof clean.value === "string") {
      const word = clean.value.trim().toLowerCase();
      if (word === "true" || word === "false") clean.value = word === "true";
    }
    return { ...clean, column: column.index };
  });

  const query = {};
  if (filters.length > 0) query.filters = JSON.stringify(filters);
  if (typeof args?.search === "string" && args.search.trim() !== "") {
    query.search = args.search;
    if (typeof args.searchColumn === "string" && args.searchColumn.trim() !== "") {
      query.searchColumn = String(findColumnByName(columns, args.searchColumn, "search column").index);
    }
  }
  if (args?.hasMissing === true) query.hasMissing = "true";

  const request = parseExplorerQuery(query); // INVALID_EXPLORER_QUERY (400) on a bad shape
  const { totalMatching, items } = queryRows({ columns, rows }, request, { page: 1, limit: SAMPLE_ROW_NUMBERS });
  return {
    matchingRows: totalMatching,
    totalRows: rows.length,
    firstMatchingRowNumbers: items.map((item) => item.rowNumber), // original 1-based row numbers
  };
}
