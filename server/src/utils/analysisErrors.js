import { AppError } from "./AppError.js";

// Errors for the analysis endpoints, in the same style as datasetErrors.js.
// Usage:  throw analysisError('ANALYSIS_NOT_FOUND');
// Dataset-level problems (bad id, unknown dataset, database down, stored file missing)
// reuse the codes in datasetErrors.js and fileStorage.js.

const DEFINITIONS = {
  ANALYSIS_NOT_FOUND: {
    status: 404,
    message: () => "This dataset has not been analyzed yet. Run the analysis first.",
  },
};

export const ANALYSIS_ERROR_CODES = Object.freeze(Object.keys(DEFINITIONS));

export function analysisError(code) {
  const definition = DEFINITIONS[code];
  if (!definition) throw new Error(`Unknown analysis error code: ${code}`);
  return new AppError(definition.status, code, definition.message());
}
