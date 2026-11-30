import { isMissingValue } from "../../../utils/missingValues.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-04): exact duplicate rows.
//
// Comparison rule (D53): every cell is trimmed and compared as text, in file column order.
// All missing forms (blank, NA, N/A, NULL, NaN) count as the same "missing" value, so a row
// with a blank equals a row with "NA" in the same place. Case matters ("a" differs from "A").
// The FIRST occurrence of a row is never a duplicate; each later identical row is.
// Row numbers are 1-based among real records, as in the rows endpoint.

const EXAMPLES_LIMIT = 10;
const CELL_TEXT_LIMIT = 60; // long cells are shortened in the examples only

// Rows are compared by this key; JSON keeps cell boundaries unambiguous.
const MISSING_KEY = null;
const rowKey = (row, columns) =>
  JSON.stringify(
    columns.map((column) => {
      const cell = row[column.index];
      return isMissingValue(cell) ? MISSING_KEY : String(cell).trim();
    }),
  );

const exampleCell = (cell) => {
  if (isMissingValue(cell)) return null; // shown as "(empty)" by the UI
  const text = String(cell).trim();
  return text.length > CELL_TEXT_LIMIT ? `${text.slice(0, CELL_TEXT_LIMIT)}…` : text;
};

export class DuplicateRowsStrategy extends AnalysisStrategy {
  get key() {
    return "duplicates";
  }

  analyze({ columns, rows }) {
    const firstSeen = new Map(); // row key -> row number of its first occurrence
    const repeated = new Set(); // row keys that occur more than once
    const examples = [];
    let duplicateCount = 0;

    rows.forEach((row, rowIndex) => {
      const key = rowKey(row, columns);
      const rowNumber = rowIndex + 1;
      if (!firstSeen.has(key)) {
        firstSeen.set(key, rowNumber);
        return;
      }
      duplicateCount += 1;
      repeated.add(key);
      if (examples.length < EXAMPLES_LIMIT) {
        examples.push({
          rowNumber,
          duplicateOfRow: firstSeen.get(key),
          values: columns.map((column) => exampleCell(row[column.index])),
        });
      }
    });

    return {
      rowCount: rows.length,
      duplicateCount,
      duplicatePercent: rows.length === 0 ? 0 : (duplicateCount / rows.length) * 100,
      uniqueRowCount: rows.length - duplicateCount,
      repeatedRowGroups: repeated.size, // how many different rows occur more than once
      columnNames: columns.map((column) => column.name), // labels for the example values
      examples,
    };
  }
}
