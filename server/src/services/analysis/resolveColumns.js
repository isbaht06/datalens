import { inferColumnType } from "../profiling/inferColumnTypes.js";

// Uses the type saved at upload (D44). Datasets saved before type inference have type null:
// infer it from the rows instead. A column whose cells are all missing stays null.
// Shared by the analysis service and the chart service so both see identical column types.
export function resolveColumns(storedColumns, rows) {
  return storedColumns.map((column) => ({
    index: column.index,
    name: column.name,
    originalName: column.originalName,
    type:
      column.type ??
      inferColumnType(
        rows.map((row) => row[column.index]),
        column.name,
      ),
  }));
}
