// Measures the Data Explorer on a generated 100,000-row CSV (the project's row limit), with the
// real parser, type inference and queryRows. Nothing is stored or sent anywhere.
//
//   npm run bench:explorer
//
// Each request of the real API = parse the stored file (D41) + one query below, so the
// numbers add up as "parse + query". Use them to decide whether a cache is ever needed (D48).
import { performance } from "node:perf_hooks";
import { getParserCreator } from "../src/services/parsing/parserSelector.js";
import { inferColumnTypes } from "../src/services/profiling/inferColumnTypes.js";
import { queryRows } from "../src/services/explorer/queryRows.js";
import { parseExplorerQuery } from "../src/services/explorer/explorerQuery.js";
import { buildColumnDetails } from "../src/services/explorer/columnDetails.js";

const ROWS = 100000;
const REGIONS = ["North", "South", "East", "West", "Central"];

// Deterministic data (no randomness), so runs are comparable.
const lines = ["Date,Region,Product,Units,Revenue,Notes,Score,Flag"];
for (let i = 0; i < ROWS; i += 1) {
  const day = String((i % 28) + 1).padStart(2, "0");
  const month = String((i % 12) + 1).padStart(2, "0");
  const revenue = i % 97 === 0 ? "" : ((i * 7919) % 10000) / 10;
  lines.push(
    `2024-${month}-${day},${REGIONS[i % 5]},Product ${i % 40},${(i * 31) % 50},${revenue},note number ${i},${((i * 13) % 1000) / 10},${i % 2 === 0}`,
  );
}
const buffer = Buffer.from(`${lines.join("\n")}\n`);

const time = (label, work) => {
  const start = performance.now();
  const result = work();
  console.log(`${label.padEnd(44)} ${(performance.now() - start).toFixed(0).padStart(6)} ms`);
  return result;
};

console.log(`Data Explorer benchmark: ${ROWS} rows x 8 columns, ${(buffer.length / 1048576).toFixed(1)} MB CSV\n`);
const parsed = time("parse CSV (Factory Method parser)", () =>
  getParserCreator(".csv").parseFile({ buffer }, { maxRows: ROWS, maxColumns: 200 }),
);
const columns = time("infer column types", () => inferColumnTypes(parsed.columns, parsed.rows));
const dataset = { columns, rows: parsed.rows };
const paging = { page: 1, limit: 50 };
const filters = (list) => JSON.stringify(list);

const scenarios = [
  ["no query (page 1)", {}],
  ["search, rare word (note number 99999)", { search: "note number 99999" }],
  ["search, frequent word (product)", { search: "product" }],
  ["numeric filter (Units 10 to 20)", { filters: filters([{ column: 3, op: "between", min: 10, max: 20 }]) }],
  ["date filter (Mar to May)", { filters: filters([{ column: 0, op: "between", from: "2024-03-01", to: "2024-05-31" }]) }],
  ["category filter (Region = North)", { filters: filters([{ column: 1, op: "equals", value: "North" }]) }],
  ["sort numeric descending (Revenue)", { sortBy: "4", sortDir: "desc" }],
  ["sort text ascending (Notes)", { sortBy: "5" }],
  ["rows with missing values", { hasMissing: "true" }],
  ["filter + search + sort combined", {
    search: "product 1", sortBy: "6", sortDir: "desc",
    filters: filters([{ column: 1, op: "equals", value: "East" }]),
  }],
];
for (const [label, query] of scenarios) {
  const result = time(`query: ${label}`, () => queryRows(dataset, parseExplorerQuery(query), paging));
  console.log(`${" ".repeat(44)} -> ${result.totalMatching} matching rows`);
}
time("column details (all columns, Day 5 statistics)", () => buildColumnDetails(dataset));
