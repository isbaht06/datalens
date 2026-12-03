import fs from "node:fs";
import { getParserCreator } from "../../src/services/parsing/parserSelector.js";
import { inferColumnTypes } from "../../src/services/profiling/inferColumnTypes.js";

// Loads a real sample-data CSV with the real parser and the real type inference, exactly as the
// upload does. Returns { columns: [{index, name, type, ...}], rows }.
const LIMITS = { maxRows: 100000, maxColumns: 200 };

export function loadFixture(fileName) {
  const buffer = fs.readFileSync(new URL(`../../../sample-data/${fileName}`, import.meta.url));
  const parsed = getParserCreator(".csv").parseFile({ buffer }, LIMITS);
  return { columns: inferColumnTypes(parsed.columns, parsed.rows), rows: parsed.rows };
}

/** Builds a context by hand for edge cases: types is a list like ["date", "numeric"]. */
export function makeContext(names, types, rows) {
  return { columns: names.map((name, index) => ({ index, name, type: types[index] })), rows };
}

/** Fails if a value contains NaN, Infinity or undefined anywhere (results must be JSON-safe). */
export function assertJsonSafe(value, where = "result") {
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${where} is ${value}`);
  if (value === undefined) throw new Error(`${where} is undefined`);
  if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) assertJsonSafe(inner, `${where}.${key}`);
  }
}
