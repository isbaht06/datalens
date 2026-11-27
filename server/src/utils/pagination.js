import { datasetError } from "./datasetErrors.js";

// Pagination helpers shared by the dataset list and the dataset rows endpoints.
// Pure functions: no database, no Express, easy to test.
//
// Invalid values are REJECTED with INVALID_PAGINATION (400), never silently corrected,
// so a bug in the client shows up instead of being hidden (decision D38).

// Defaults and maximums per endpoint (decision D38).
export const LIST_PAGINATION = Object.freeze({
  defaultLimit: 10,
  maxLimit: 100,
});
export const ROWS_PAGINATION = Object.freeze({
  defaultLimit: 50,
  maxLimit: 200,
});

// Highest page number accepted. It keeps (page - 1) * limit far below the largest safe
// integer, so the database never receives a nonsense skip value.
export const MAX_PAGE = 1_000_000;

// Only plain digits: rejects "1.5", "-1", "+2", "1e3", "0x10", " 2" and "".
const PLAIN_WHOLE_NUMBER = /^[0-9]+$/;

function invalid(detail) {
  return datasetError("INVALID_PAGINATION", { detail });
}

// Reads one query value. Missing -> fallback. A repeated parameter (?page=1&page=2) arrives
// as an array and an object arrives from "page[a]=1" parsers; both fail the string check.
function readWholeNumber(name, raw, fallback) {
  if (raw === undefined) return fallback;
  if (typeof raw !== "string" || !PLAIN_WHOLE_NUMBER.test(raw)) {
    throw invalid(`${name} must be a whole number such as 1 or 25.`);
  }
  return Number(raw);
}

/**
 * Reads and validates `page` and `limit` from an Express query object.
 * Other query keys (search, sortBy, ...) are ignored here.
 * @param {object|undefined} query  req.query
 * @param {{defaultLimit: number, maxLimit: number}} limits  LIST_PAGINATION or ROWS_PAGINATION
 * @returns {{page: number, limit: number}}
 */
export function parsePagination(query, { defaultLimit, maxLimit }) {
  const page = readWholeNumber("page", query?.page, 1);
  const limit = readWholeNumber("limit", query?.limit, defaultLimit);

  if (page < 1) throw invalid("page must be at least 1.");
  if (page > MAX_PAGE)
    throw invalid(`page must be at most ${MAX_PAGE.toLocaleString("en-US")}.`);
  if (limit < 1) throw invalid("limit must be at least 1.");
  if (limit > maxLimit) throw invalid(`limit must be at most ${maxLimit}.`);

  return { page, limit };
}

/**
 * Page arithmetic. `skip` is how many items come before the requested page.
 * A page past the last page is NOT an error: skip is simply beyond the data, so the
 * caller returns an empty list while totalPages still tells the truth.
 * @returns {{page: number, limit: number, totalItems: number, totalPages: number, skip: number}}
 */
export function paginate({ page, limit, totalItems }) {
  return {
    page,
    limit,
    totalItems,
    totalPages: Math.ceil(totalItems / limit),
    skip: (page - 1) * limit,
  };
}
