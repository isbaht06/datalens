import path from "node:path";
import { uploadError } from "../../utils/uploadErrors.js";
import { CsvParserCreator } from "./CsvParserCreator.js";
import { XlsxParserCreator } from "./XlsxParserCreator.js";

// Chooses the Concrete Creator (Factory Method pattern) for an uploaded file.
// This registry is the ONLY place that knows which extension belongs to which creator.
// Supporting a new format later = one new Parser/Creator pair + one line here.
const CREATORS = Object.freeze({
  ".csv": CsvParserCreator,
  ".xlsx": XlsxParserCreator,
});

/** Lower-case extension including the dot ('.CSV' -> '.csv'), or '' when there is none. */
export function getExtension(filename) {
  return path.extname(String(filename ?? "")).toLowerCase();
}

/** Returns a new creator for the extension, or throws UNSUPPORTED_FILE_TYPE (415). */
export function getParserCreator(extension) {
  const Creator = CREATORS[extension];
  if (!Creator) {
    throw uploadError("UNSUPPORTED_FILE_TYPE", { extension });
  }
  return new Creator();
}
