// Data Explorer rules that do not need React (tested with node --test). They mirror the server
// rules in server/src/services/explorer/ so invalid choices are explained at once; the server
// stays the authority and re-checks everything.

export const MAX_FILTERS = 10;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_FILTER_TEXT_LENGTH = 200;
export const DEFAULT_LIMIT = 25;

const PLAIN_NUMBER = /^[-+]?(?:\d+(?:\.\d+)?|\d+\.|\.\d+)(?:[eE][-+]?\d+)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const MISSING_OPS = [
  { id: "missing", label: "Is missing" },
  { id: "present", label: "Has a value" },
];
const TEXT_OPS = [
  { id: "equals", label: "Is exactly" },
  { id: "contains", label: "Contains" },
  ...MISSING_OPS,
];

// Which operators suit which column type (same table as the server).
const OPS_BY_TYPE = {
  numeric: [{ id: "between", label: "Between" }, ...MISSING_OPS],
  date: [{ id: "between", label: "Between" }, ...MISSING_OPS],
  boolean: [{ id: "equals", label: "Is" }, ...MISSING_OPS],
  categorical: TEXT_OPS,
  identifier: TEXT_OPS,
};

/** Filter operators offered for a column type. An unknown type (all cells empty) has two. */
export function opsForType(type) {
  return typeof type === "string" && Object.hasOwn(OPS_BY_TYPE, type) ? OPS_BY_TYPE[type] : MISSING_OPS;
}

/** The Explorer's state before the user does anything. */
export const DEFAULT_QUERY = Object.freeze({
  search: "",
  searchColumn: null,
  sortBy: null,
  sortDir: "asc",
  filters: Object.freeze([]),
  hasMissing: false,
  page: 1,
  limit: DEFAULT_LIMIT,
});

/** True when anything narrows or reorders the rows (page and page size do not count). */
export function hasActiveQuery(query) {
  return (
    query.search.trim() !== "" ||
    query.filters.length > 0 ||
    query.hasMissing ||
    query.sortBy !== null
  );
}

/** True when rows are narrowed (search, filters, missing). A sort alone does not narrow. */
export function isNarrowed(query) {
  return query.search.trim() !== "" || query.filters.length > 0 || query.hasMissing;
}

/** Query parameters for GET /api/datasets/:id/rows. Defaults are left out. */
export function buildRowsParams(query) {
  const params = { page: query.page, limit: query.limit };
  const search = query.search.trim();
  if (search !== "") {
    params.search = search;
    if (query.searchColumn !== null) params.searchColumn = query.searchColumn;
  }
  if (query.sortBy !== null) {
    params.sortBy = query.sortBy;
    params.sortDir = query.sortDir;
  }
  if (query.filters.length > 0) params.filters = JSON.stringify(query.filters);
  if (query.hasMissing) params.hasMissing = "true";
  return params;
}

/** Clicking a header cycles ascending -> descending -> original order. */
export function nextSort(query, columnIndex) {
  if (query.sortBy !== columnIndex) return { sortBy: columnIndex, sortDir: "asc" };
  if (query.sortDir === "asc") return { sortBy: columnIndex, sortDir: "desc" };
  return { sortBy: null, sortDir: "asc" };
}

// ---- filter drafts (what the filter form holds before Apply) ----

export function emptyDraft(column) {
  const type = column?.type ?? null;
  return {
    column: column?.index ?? 0,
    op: opsForType(type)[0].id,
    min: "",
    max: "",
    from: "",
    to: "",
    value: type === "boolean" ? "true" : "",
  };
}

const blank = (text) => String(text ?? "").trim() === "";

/** An error message for a draft that cannot be applied, or null when it is fine. */
export function validateDraft(draft, type) {
  if (!opsForType(type).some((op) => op.id === draft.op)) {
    return "This operator does not suit the column type.";
  }
  if (draft.op === "between" && type === "numeric") {
    const { min, max } = draft;
    if (blank(min) && blank(max)) return "Enter a minimum, a maximum, or both.";
    for (const text of [min, max]) {
      if (!blank(text) && !PLAIN_NUMBER.test(String(text).trim())) return "Use plain numbers such as 30 or 12.5.";
    }
    if (!blank(min) && !blank(max) && Number(min) > Number(max)) return "The minimum cannot be larger than the maximum.";
    return null;
  }
  if (draft.op === "between") {
    const { from, to } = draft;
    if (blank(from) && blank(to)) return "Choose a start date, an end date, or both.";
    for (const text of [from, to]) {
      if (!blank(text) && !ISO_DATE.test(text)) return "Use dates like 2024-03-15.";
    }
    if (!blank(from) && !blank(to) && from > to) return "The start date cannot be after the end date.";
    return null;
  }
  if (draft.op === "equals" && type === "boolean") {
    return draft.value === "true" || draft.value === "false" ? null : "Choose true or false.";
  }
  if (draft.op === "equals" || draft.op === "contains") {
    if (blank(draft.value)) return "Enter a value.";
    if (String(draft.value).trim().length > MAX_FILTER_TEXT_LENGTH) {
      return `Use at most ${MAX_FILTER_TEXT_LENGTH} characters.`;
    }
  }
  return null;
}

/** The filter object the API expects. Call only after validateDraft returned null. */
export function draftToFilter(draft, type) {
  const base = { column: draft.column, op: draft.op };
  if (draft.op === "missing" || draft.op === "present") return base;
  if (draft.op === "between" && type === "numeric") {
    return {
      ...base,
      ...(blank(draft.min) ? {} : { min: Number(draft.min) }),
      ...(blank(draft.max) ? {} : { max: Number(draft.max) }),
    };
  }
  if (draft.op === "between") {
    return { ...base, ...(blank(draft.from) ? {} : { from: draft.from }), ...(blank(draft.to) ? {} : { to: draft.to }) };
  }
  if (draft.op === "equals" && type === "boolean") return { ...base, value: draft.value === "true" };
  return { ...base, value: String(draft.value).trim() };
}

/** Adds a filter, replacing the existing one on the same column (one filter per column). */
export function upsertFilter(filters, filter) {
  const others = filters.filter((existing) => existing.column !== filter.column);
  return [...others, filter].slice(-MAX_FILTERS);
}

export const removeFilter = (filters, column) => filters.filter((filter) => filter.column !== column);

/** Whether another filter can still be added for this column. */
export const canAddFilter = (filters, column) =>
  filters.length < MAX_FILTERS || filters.some((filter) => filter.column === column);

/** A short sentence for a filter chip: "Age: 30 to 50". */
export function describeFilter(filter, columnName) {
  const name = columnName ?? `Column ${filter.column}`;
  switch (filter.op) {
    case "missing":
      return `${name} is missing`;
    case "present":
      return `${name} has a value`;
    case "contains":
      return `${name} contains "${filter.value}"`;
    case "equals":
      return `${name} = ${String(filter.value)}`;
    default: {
      const low = filter.min ?? filter.from;
      const high = filter.max ?? filter.to;
      const isDate = filter.from !== undefined || filter.to !== undefined;
      if (low !== undefined && high !== undefined) return `${name}: ${low} to ${high}`;
      if (low !== undefined) return isDate ? `${name}: from ${low}` : `${name} ≥ ${low}`;
      return isDate ? `${name}: up to ${high}` : `${name} ≤ ${high}`;
    }
  }
}

// ---- cell display ----

/**
 * How one cell is shown. `kind` is "value", "blank" (empty cell, shown as an em dash) or
 * "placeholder" (text such as NA that the server treats as missing: shown exactly as stored).
 * `isMissing` comes from the server's `missing` list, so the Explorer never has its own rule.
 */
export function describeCell(value, isMissing) {
  const text = value === null || value === undefined ? "" : String(value);
  if (text.trim() === "") return { kind: "blank", text: "—", full: "" };
  return { kind: isMissing ? "placeholder" : "value", text, full: text };
}

/** Shortens long text for a table cell (the full text stays in the title and the drawer). */
export function truncate(text, max = 60) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
