import { AppError } from "./AppError.js";

// Errors for the report endpoints (Day 11), in the same style as aiErrors.js and datasetErrors.js.
// Usage:  throw reportError("REPORT_NOT_FOUND");
// Dataset-level problems (bad id, unknown dataset, database down) reuse datasetErrors.js, a dataset
// that was never analyzed reuses ANALYSIS_NOT_FOUND (analysisErrors.js), chart rule problems reuse
// INVALID_CHART_REQUEST (chartErrors.js) and Gemini problems reuse the AI_* codes (aiErrors.js).

const DEFINITIONS = {
  INVALID_REPORT_REQUEST: {
    status: 400,
    // `detail` says which rule failed, e.g. "Choose at least one section."
    message: ({ detail = "Check the sections and charts you selected." } = {}) => `Invalid report request. ${detail}`,
  },
  INVALID_REPORT_ID: { status: 400, message: () => "The report id is not valid." },
  REPORT_NOT_FOUND: { status: 404, message: () => "This report was not found." },
  REPORT_NOT_READY: {
    status: 409,
    message: ({ status = "not ready" } = {}) => `This report has no PDF to show (status: ${status}).`,
  },
  REPORT_FILE_MISSING: {
    status: 404,
    message: () => "The stored PDF for this report could not be found. Generate the report again.",
  },
  ANALYSIS_OUTDATED: {
    status: 409,
    // `sections` are the labels of the selected sections that the saved analysis cannot supply.
    message: ({ sections = [] } = {}) =>
      `The saved analysis is too old for: ${sections.join(", ")}. Run the analysis again, then generate the report.`,
  },
  REPORT_DELETE_FAILED: {
    status: 500,
    // The PDF file could not be removed; the record is kept so the deletion can be retried.
    message: () => "The report could not be deleted. Please try again.",
  },
  REPORT_GENERATION_FAILED: {
    status: 500,
    message: () => "The PDF report could not be generated. Please try again.",
  },
};

export const REPORT_ERROR_CODES = Object.freeze(Object.keys(DEFINITIONS));

/** Builds an AppError for a known report error code. `params` fills in the message. */
export function reportError(code, params = {}) {
  const definition = DEFINITIONS[code];
  if (!definition) throw new Error(`Unknown report error code: ${code}`);
  return new AppError(definition.status, code, definition.message(params));
}
