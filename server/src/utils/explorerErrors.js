import { AppError } from "./AppError.js";

// One error for every Data Explorer request the server cannot honour: a bad search, filter
// or sort parameter, or a filter that does not suit the column's type. The message always
// says WHAT to change, because the Explorer shows it to the user as written (same style as
// chartErrors.js). Pagination mistakes stay INVALID_PAGINATION.
export const INVALID_EXPLORER_QUERY = "INVALID_EXPLORER_QUERY";

export function explorerError(message) {
  return new AppError(400, INVALID_EXPLORER_QUERY, message);
}
