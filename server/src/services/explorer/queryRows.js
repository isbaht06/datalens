import { isMissingValue } from "../../utils/missingValues.js";
import { explorerError } from "../../utils/explorerErrors.js";
import { parseIsoDate } from "../profiling/inferColumnTypes.js";
import { compareLabels, readNumber } from "../analysis/cellValues.js";

// Data Explorer engine (Day 8). Searches, filters, sorts and pages the FULL list of parsed
// rows in memory. The caller re-reads the stored file first (D41), so every operation sees
// the whole dataset, never just the page on screen. Nothing is copied or changed: rows keep
// their original values and their original 1-based row numbers.
//
// Order of operations: filters + search + hasMissing -> sort -> page.
// "Missing" is always utils/missingValues.js (the one rule of D44), never a second definition.
//
// Which filter operators suit which column type (a column typed null has only missing cells):
//   numeric                    between, missing, present
//   date                       between, missing, present
//   boolean                    equals (true/false), missing, present
//   categorical, identifier    equals, contains, missing, present (identifiers are text here)

const TRUE_TEXT = /^true$/i;

const OPS_BY_TYPE = {
  numeric: ["between", "missing", "present"],
  date: ["between", "missing", "present"],
  boolean: ["equals", "missing", "present"],
  categorical: ["equals", "contains", "missing", "present"],
  identifier: ["equals", "contains", "missing", "present"],
};

const cellText = (cell) => String(cell).trim();
const isTrue = (cell) => cell === true || (typeof cell === "string" && TRUE_TEXT.test(cell.trim()));

// ---- filters: one predicate (cell -> boolean) per filter, built once per request ----

function buildPredicate(filter, column) {
  const { op } = filter;
  if (op === "missing") return (cell) => isMissingValue(cell);
  if (op === "present") return (cell) => !isMissingValue(cell);

  // Missing cells never satisfy between / equals / contains: only "missing" selects them.
  if (op === "between" && column.type === "numeric") {
    const { min, max } = filter;
    if (filter.from !== undefined) {
      throw explorerError(`"${column.name}" is numeric: use min and max, not from and to.`);
    }
    return (cell) => {
      const value = readNumber(cell);
      return value !== null && (min === null || value >= min) && (max === null || value <= max);
    };
  }
  if (op === "between" && column.type === "date") {
    const { from, to } = filter;
    if (filter.min !== undefined) {
      throw explorerError(`"${column.name}" is a date column: use from and to, not min and max.`);
    }
    return (cell) => {
      const time = parseIsoDate(cell);
      return time !== null && (from === null || time >= from) && (to === null || time <= to);
    };
  }
  if (op === "equals" && column.type === "boolean") {
    if (typeof filter.value !== "boolean") {
      throw explorerError(`"${column.name}" is true/false: filter by true or false.`);
    }
    return (cell) => !isMissingValue(cell) && isTrue(cell) === filter.value;
  }
  if (op === "equals") {
    if (typeof filter.value !== "string") {
      throw explorerError(`"${column.name}" is not true/false: filter by a text value.`);
    }
    return (cell) => !isMissingValue(cell) && cellText(cell) === filter.value;
  }
  // contains
  const needle = filter.value.toLowerCase();
  return (cell) => !isMissingValue(cell) && String(cell).toLowerCase().includes(needle);
}

function compileFilters(filters, columnsByIndex) {
  return filters.map((filter) => {
    const column = columnsByIndex.get(filter.column);
    if (!column) throw explorerError(`Column ${filter.column} does not exist.`);
    const allowed = OPS_BY_TYPE[column.type] ?? ["missing", "present"];
    if (!allowed.includes(filter.op)) {
      const typeLabel = column.type ?? "empty";
      throw explorerError(
        `"${column.name}" is a ${typeLabel} column, so it cannot be filtered with "${filter.op}". Use: ${allowed.join(", ")}.`,
      );
    }
    return { index: column.index, test: buildPredicate(filter, column) };
  });
}

// ---- search ----

// Which column indexes the search reads: one column, or all of them.
function searchColumns(request, columns, columnsByIndex) {
  if (request.searchColumn === null) return columns.map((column) => column.index);
  if (!columnsByIndex.has(request.searchColumn)) {
    throw explorerError(`Column ${request.searchColumn} does not exist.`);
  }
  return [request.searchColumn];
}

// Case-insensitive substring match on the raw cell text (placeholders such as NA included:
// the user sees that text). A blank cell has no text, so it never matches a non-empty search.
function makeSearchTest(needleText, indexes) {
  const needle = needleText.toLowerCase();
  return (row) => {
    for (const index of indexes) {
      const cell = row[index];
      if (cell === null || cell === undefined) continue;
      if (String(cell).toLowerCase().includes(needle)) return true;
    }
    return false;
  };
}

// ---- sort ----

// One comparable key per cell. null = missing (always sorted last).
function sortKeyReader(column) {
  switch (column.type) {
    case "numeric":
      return (cell) => readNumber(cell);
    case "date":
      return (cell) => (isMissingValue(cell) ? null : parseIsoDate(cell));
    case "boolean":
      return (cell) => (isMissingValue(cell) ? null : isTrue(cell) ? 1 : 0);
    default:
      // Text, identifiers and mixed columns sort as text. Identifiers are labels, not measures.
      return (cell) => (isMissingValue(cell) ? null : cellText(cell));
  }
}

function compareKeys(a, b) {
  if (typeof a === "string") {
    // Case-insensitive first, then code-point order (no locale: the result is deterministic).
    return compareLabels(a.toLowerCase(), b.toLowerCase()) || compareLabels(a, b);
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

// Returns the matching row positions in sorted order. Ties keep the original row order and
// missing cells go last in BOTH directions.
function sortPositions(positions, rows, column, direction) {
  const read = sortKeyReader(column);
  const keys = positions.map((position) => read(rows[position][column.index]));
  const order = positions.map((_, slot) => slot);
  const sign = direction === "desc" ? -1 : 1;
  order.sort((a, b) => {
    const keyA = keys[a];
    const keyB = keys[b];
    if (keyA === null || keyB === null) {
      if (keyA === keyB) return positions[a] - positions[b];
      return keyA === null ? 1 : -1; // missing last, whatever the direction
    }
    return sign * compareKeys(keyA, keyB) || positions[a] - positions[b];
  });
  return order.map((slot) => positions[slot]);
}

// ---- main entry ----

/** Indexes of the missing cells of one row (the highlighting the Explorer shows). */
export function missingIndexes(row, columns) {
  const missing = [];
  for (const column of columns) {
    if (isMissingValue(row[column.index])) missing.push(column.index);
  }
  return missing;
}

/**
 * @param {{columns: Array<{index:number,name:string,type:string|null}>, rows: Array[]}} dataset
 *   resolved columns (resolveColumns) and the full parsed rows
 * @param {object} request  normalized request from parseExplorerQuery (or EMPTY_REQUEST)
 * @param {{page: number, limit: number}} paging  already validated
 * @returns {{totalMatching: number, items: Array<{rowNumber:number, values:Array, missing:number[]}>}}
 * @throws INVALID_EXPLORER_QUERY (400) when a filter, search column or sort column does not fit
 */
export function queryRows({ columns, rows }, request, { page, limit }) {
  const columnsByIndex = new Map(columns.map((column) => [column.index, column]));

  // Validate and compile everything BEFORE touching the rows, so a bad request fails fast.
  const tests = compileFilters(request.filters, columnsByIndex);
  const searchTest =
    request.search === null
      ? null
      : makeSearchTest(request.search, searchColumns(request, columns, columnsByIndex));
  const sortColumn = request.sortBy === null ? null : columnsByIndex.get(request.sortBy);
  if (request.sortBy !== null && !sortColumn) {
    throw explorerError(`Column ${request.sortBy} does not exist.`);
  }

  // One pass over all rows. Cheap tests first; the search (the costliest) last.
  let positions;
  if (tests.length === 0 && searchTest === null && !request.hasMissing) {
    positions = rows.map((_, position) => position);
  } else {
    positions = [];
    for (let position = 0; position < rows.length; position += 1) {
      const row = rows[position];
      let keep = true;
      for (const { index, test } of tests) {
        if (!test(row[index])) {
          keep = false;
          break;
        }
      }
      if (keep && request.hasMissing && missingIndexes(row, columns).length === 0) keep = false;
      if (keep && searchTest !== null && !searchTest(row)) keep = false;
      if (keep) positions.push(position);
    }
  }

  const ordered = sortColumn ? sortPositions(positions, rows, sortColumn, request.sortDir) : positions;

  const skip = (page - 1) * limit;
  const items = ordered.slice(skip, skip + limit).map((position) => ({
    rowNumber: position + 1, // the ORIGINAL 1-based row number, whatever the sort or filter
    values: rows[position],
    missing: missingIndexes(rows[position], columns),
  }));
  return { totalMatching: ordered.length, items };
}

/** Echo of the applied request for the response (so the client can show what was applied). */
export function describeRequest(request) {
  return {
    search: request.search,
    searchColumn: request.searchColumn,
    filters: request.filters.map((filter) => ({ ...filter })),
    sortBy: request.sortBy,
    sortDir: request.sortDir,
    hasMissing: request.hasMissing,
  };
}
