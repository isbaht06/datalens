import { AppError } from "./AppError.js";

// One error for every chart request the server cannot honour: a bad parameter, a column that
// does not suit the chart type, or data that cannot be drawn (for example a constant column
// in a histogram). The message always says WHAT to change, because the Visualization Explorer
// shows it to the user as written.
export const INVALID_CHART_REQUEST = "INVALID_CHART_REQUEST";

export function chartError(message) {
  return new AppError(400, INVALID_CHART_REQUEST, message);
}
