import { isMissingValue } from "../../../utils/missingValues.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-04): where is data missing?
//
// Uses the ONE shared missing rule (utils/missingValues.js, D44): blank text, null, NaN and
// the placeholders NA, N/A, NULL, NaN. Cells are only counted, never changed.
// Row numbers are 1-based among real records, the same numbers the rows endpoint returns.

const WORST_ROWS_LIMIT = 10;

export class MissingValuesStrategy extends AnalysisStrategy {
  get key() {
    return "missing";
  }

  analyze({ columns, rows }) {
    const perColumn = columns.map(() => 0);
    const perRow = []; // { rowNumber, missingCount } for rows that have at least one
    let missingCells = 0;

    rows.forEach((row, rowIndex) => {
      let inRow = 0;
      columns.forEach((column, position) => {
        if (isMissingValue(row[column.index])) {
          perColumn[position] += 1;
          inRow += 1;
        }
      });
      if (inRow > 0) perRow.push({ rowNumber: rowIndex + 1, missingCount: inRow });
      missingCells += inRow;
    });

    const totalCells = rows.length * columns.length;
    const percent = (part, whole) => (whole === 0 ? 0 : (part / whole) * 100);

    return {
      totalCells,
      missingCells,
      missingPercent: percent(missingCells, totalCells),
      rowsWithMissing: perRow.length,
      completeRows: rows.length - perRow.length,
      columns: columns.map((column, position) => ({
        index: column.index,
        name: column.name,
        missingCount: perColumn[position],
        missingPercent: percent(perColumn[position], rows.length),
      })),
      // Rows with the most missing cells first; ties by row number so the output is stable.
      worstRows: [...perRow]
        .sort((a, b) => b.missingCount - a.missingCount || a.rowNumber - b.rowNumber)
        .slice(0, WORST_ROWS_LIMIT),
    };
  }
}
