// Shared helpers for the AI tools. Gemini sees column NAMES (not indexes), so the tools map a
// name back to the real column before calling the existing Day 7 / Day 8 code.

const MAX_LISTED_NAMES = 40;

/** A mistake in the arguments Gemini sent. The message goes back to Gemini so it can correct itself. */
export class ToolInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "ToolInputError";
  }
}

const listNames = (columns) => {
  const names = columns.slice(0, MAX_LISTED_NAMES).map((column) => `"${column.name}"`);
  const more = columns.length > MAX_LISTED_NAMES ? ` and ${columns.length - MAX_LISTED_NAMES} more` : "";
  return `${names.join(", ")}${more}`;
};

/** Finds a column by its exact name, or by a case-insensitive name when that is unambiguous. */
export function findColumnByName(columns, name, role = "column") {
  if (typeof name !== "string" || name.trim() === "") {
    throw new ToolInputError(`The ${role} name is missing. Columns: ${listNames(columns)}.`);
  }
  const wanted = name.trim();
  const exact = columns.find((column) => column.name === wanted);
  if (exact) return exact;
  const loose = columns.filter((column) => column.name.toLowerCase() === wanted.toLowerCase());
  if (loose.length === 1) return loose[0];
  throw new ToolInputError(`There is no ${role} named "${wanted}". Columns: ${listNames(columns)}.`);
}

/** Removes null, undefined and empty-string properties (models often send them for "not used"). */
export function withoutEmpty(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== null && value !== undefined && value !== ""),
  );
}

export { listNames };
