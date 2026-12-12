import { parseIsoDate } from "../profiling/inferColumnTypes.js";
import { explorerError } from "../../utils/explorerErrors.js";

// Turns the query string of GET /api/datasets/:id/rows into a normalized Explorer request.
// Only the SHAPE is checked here (pure code, no data). Whether a filter suits its column's
// type is checked later by queryRows.js, which knows the types.
//
//   search        text to find in any cell, 1-100 characters after trimming
//   searchColumn  column index: search only that column (needs `search`)
//   filters       URL-encoded JSON array, at most 10, one per column (see below)
//   sortBy        column index, with sortDir asc | desc (default asc)
//   hasMissing    true | false: keep only rows with at least one missing cell
//
// A filter is { column, op, ... }:
//   between   numeric columns: { min?, max? }; date columns: { from?, to? } (inclusive)
//   equals    { value }: text (trimmed, case-sensitive) or true/false for boolean columns
//   contains  { value }: text, case-insensitive
//   missing   no extra fields
//   present   no extra fields
//
// Unknown query keys (page, limit, ...) are ignored here. Invalid values are rejected with
// INVALID_EXPLORER_QUERY (400), never silently corrected, like pagination (D38).

export const MAX_SEARCH_LENGTH = 100;
export const MAX_FILTERS = 10;
export const MAX_FILTERS_JSON_LENGTH = 2000;
export const MAX_FILTER_TEXT_LENGTH = 200;
const MAX_COLUMN_INDEX = 100000;
const MS_PER_DAY = 86400000;
const DATE_ONLY = /^\d{4}[-/]\d{2}[-/]\d{2}$/;
const PLAIN_NUMBER = /^[-+]?(?:\d+(?:\.\d+)?|\d+\.|\.\d+)(?:[eE][-+]?\d+)?$/;

export const FILTER_OPS = Object.freeze(["between", "equals", "contains", "missing", "present"]);

// Fields each operator may carry (anything else is rejected, so client bugs show up).
const ALLOWED_KEYS = {
  between: ["min", "max", "from", "to"],
  equals: ["value"],
  contains: ["value"],
  missing: [],
  present: [],
};

/** The request that means "no search, no filter, no sort": the legacy GET /rows behaviour. */
export const EMPTY_REQUEST = Object.freeze({
  search: null,
  searchColumn: null,
  filters: Object.freeze([]),
  sortBy: null,
  sortDir: "asc",
  hasMissing: false,
});

/** True when the request changes the rows in any way (search, filter, hasMissing or sort). */
export function isActiveRequest(request) {
  return Boolean(
    request &&
      (request.search !== null ||
        request.filters.length > 0 ||
        request.sortBy !== null ||
        request.hasMissing),
  );
}

function single(query, name) {
  const value = query[name];
  if (value === undefined || value === "") return null;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value) || typeof value !== "string") {
    throw explorerError(`Send "${name}" once.`);
  }
  return value;
}

function columnIndex(value, label) {
  const index = typeof value === "string" ? (/^\d{1,6}$/.test(value.trim()) ? Number(value) : NaN) : value;
  if (!Number.isInteger(index) || index < 0 || index > MAX_COLUMN_INDEX) {
    throw explorerError(`${label} must be a column number such as 0 or 3.`);
  }
  return index;
}

function boundNumber(value, name) {
  if (typeof value === "number") {
    if (Number.isFinite(value)) return value;
  } else if (typeof value === "string" && PLAIN_NUMBER.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  throw explorerError(`"${name}" must be a number.`);
}

function boundDate(value, name, isEnd) {
  const time = typeof value === "string" ? parseIsoDate(value) : null;
  if (time === null) {
    throw explorerError(`"${name}" must be a valid date such as 2024-03-15.`);
  }
  // A date without a time as the END bound covers that whole day.
  return isEnd && DATE_ONLY.test(value.trim()) ? time + MS_PER_DAY - 1 : time;
}

function textValue(value) {
  if (typeof value !== "string") throw explorerError(`A filter "value" must be text.`);
  const text = value.trim();
  if (text === "") throw explorerError(`A filter "value" cannot be empty.`);
  if (text.length > MAX_FILTER_TEXT_LENGTH) {
    throw explorerError(`A filter "value" can have at most ${MAX_FILTER_TEXT_LENGTH} characters.`);
  }
  return text;
}

// Keeps numeric and date bounds separate while preserving the original validation messages.
function normalizeBetweenFilter(raw, column, op) {
  const hasNumbers = raw.min !== undefined || raw.max !== undefined;
  const hasDates = raw.from !== undefined || raw.to !== undefined;
  if (hasNumbers && hasDates) throw explorerError(`A "between" filter uses min/max OR from/to, not both.`);
  if (!hasNumbers && !hasDates) throw explorerError(`A "between" filter needs at least one bound.`);

  if (hasNumbers) {
    const min = raw.min === undefined || raw.min === null || raw.min === "" ? null : boundNumber(raw.min, "min");
    const max = raw.max === undefined || raw.max === null || raw.max === "" ? null : boundNumber(raw.max, "max");
    if (min === null && max === null) throw explorerError(`A "between" filter needs at least one bound.`);
    if (min !== null && max !== null && min > max) throw explorerError("The minimum cannot be larger than the maximum.");
    return { column, op, min, max };
  }

  const empty = (v) => v === undefined || v === null || v === "";
  const from = empty(raw.from) ? null : boundDate(raw.from, "from", false);
  const to = empty(raw.to) ? null : boundDate(raw.to, "to", true);
  if (from === null && to === null) throw explorerError(`A "between" filter needs at least one bound.`);
  if (from !== null && to !== null && from > to) throw explorerError("The start date cannot be after the end date.");
  return { column, op, from, to };
}

function normalizeFilter(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw explorerError("Each filter must be an object with a column and an op.");
  }
  const column = columnIndex(raw.column, "A filter's column");
  if (!FILTER_OPS.includes(raw.op)) {
    throw explorerError(`Unknown filter operator "${String(raw.op)}". Use one of: ${FILTER_OPS.join(", ")}.`);
  }
  const { op } = raw;
  const extra = Object.keys(raw).filter((key) => key !== "column" && key !== "op" && !ALLOWED_KEYS[op].includes(key));
  if (extra.length > 0) {
    throw explorerError(`The "${op}" filter does not use: ${extra.join(", ")}.`);
  }

  if (op === "missing" || op === "present") return { column, op };

  if (op === "contains") return { column, op, value: textValue(raw.value) };

  if (op === "equals") {
    if (typeof raw.value === "boolean") return { column, op, value: raw.value };
    return { column, op, value: textValue(raw.value) };
  }

  return normalizeBetweenFilter(raw, column, op);
}

function parseFilters(text) {
  if (text.length > MAX_FILTERS_JSON_LENGTH) {
    throw explorerError(`The filters are too long (at most ${MAX_FILTERS_JSON_LENGTH} characters).`);
  }
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw explorerError("The filters are not valid JSON.");
  }
  if (!Array.isArray(list)) throw explorerError("The filters must be a list.");
  if (list.length > MAX_FILTERS) throw explorerError(`Use at most ${MAX_FILTERS} filters.`);

  const filters = list.map(normalizeFilter);
  const seen = new Set();
  for (const filter of filters) {
    if (seen.has(filter.column)) {
      throw explorerError("Use one filter per column. Remove the duplicate.");
    }
    seen.add(filter.column);
  }
  return filters;
}

/**
 * @param {object|undefined} query  req.query
 * @returns {{search: string|null, searchColumn: number|null, filters: object[],
 *   sortBy: number|null, sortDir: "asc"|"desc", hasMissing: boolean}}
 */
export function parseExplorerQuery(query = {}) {
  const searchText = single(query, "search");
  const search = searchText === null || searchText.trim() === "" ? null : searchText.trim();
  if (search !== null && search.length > MAX_SEARCH_LENGTH) {
    throw explorerError(`The search can have at most ${MAX_SEARCH_LENGTH} characters.`);
  }

  const searchColumnText = single(query, "searchColumn");
  const searchColumn =
    search !== null && searchColumnText !== null ? columnIndex(searchColumnText, "searchColumn") : null;

  const sortByText = single(query, "sortBy");
  const sortBy = sortByText === null ? null : columnIndex(sortByText, "sortBy");
  const sortDirText = single(query, "sortDir");
  if (sortDirText !== null && sortDirText !== "asc" && sortDirText !== "desc") {
    throw explorerError(`"sortDir" must be asc or desc.`);
  }

  const missingText = single(query, "hasMissing");
  if (missingText !== null && missingText !== "true" && missingText !== "false") {
    throw explorerError(`"hasMissing" must be true or false.`);
  }

  const filtersText = single(query, "filters");

  return {
    search,
    searchColumn,
    filters: filtersText === null ? [] : parseFilters(filtersText),
    sortBy,
    sortDir: sortBy === null ? "asc" : (sortDirText ?? "asc"),
    hasMissing: missingText === "true",
  };
}
