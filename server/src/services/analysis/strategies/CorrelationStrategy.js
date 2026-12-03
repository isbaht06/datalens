import { isNumericMeasure } from "../../profiling/inferColumnTypes.js";
import { readNumber } from "../cellValues.js";
import { MIN_PAIRS, correlationStrength, pearson } from "../patternMath.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-05): Pearson correlation between numeric columns (decision D57).
//
//  - Only columns typed "numeric" (isNumericMeasure) take part; identifiers are excluded.
//  - Each pair uses its COMPLETE pairs only: rows where both cells are valid finite numbers.
//  - A pair needs at least 5 complete pairs (TOO_FEW_PAIRS), and neither column may be constant
//    (NO_VARIANCE). Numbers too large to calculate safely give NON_FINITE. Skipped pairs are
//    kept with their reason; no pair ever gets an invalid r.
//  - At most 20 columns are used (190 pairs); the rest are listed with reason COLUMN_LIMIT.
//  - r measures a LINEAR relationship only. It does not show cause and effect, and a few
//    extreme values can change it a lot.

export const MAX_COLUMNS = 20;

export class CorrelationStrategy extends AnalysisStrategy {
  get key() {
    return "correlations";
  }

  analyze({ columns, rows }) {
    const measures = columns.filter(isNumericMeasure);
    const used = measures.slice(0, MAX_COLUMNS);
    const skippedColumns = measures
      .slice(MAX_COLUMNS)
      .map((column) => ({ index: column.index, name: column.name, reason: "COLUMN_LIMIT" }));

    // Read every used column once (null = missing or not a finite number).
    const values = used.map((column) => rows.map((row) => readNumber(row[column.index])));

    const pairs = [];
    for (let i = 0; i < used.length; i += 1) {
      for (let j = i + 1; j < used.length; j += 1) {
        const xs = [];
        const ys = [];
        for (let row = 0; row < rows.length; row += 1) {
          if (values[i][row] !== null && values[j][row] !== null) {
            xs.push(values[i][row]);
            ys.push(values[j][row]);
          }
        }
        const base = {
          aIndex: used[i].index,
          aName: used[i].name,
          bIndex: used[j].index,
          bName: used[j].name,
          n: xs.length,
        };
        const result = pearson(xs, ys);
        pairs.push(
          result.status === "ok"
            ? {
                ...base,
                status: "analyzed",
                r: result.r,
                strength: correlationStrength(result.r),
                direction: result.r > 0 ? "positive" : result.r < 0 ? "negative" : "none",
              }
            : { ...base, status: "skipped", reason: result.reason },
        );
      }
    }

    // Analyzed pairs first, strongest |r| first; skipped pairs after, in column order.
    pairs.sort((a, b) => {
      if (a.status !== b.status) return a.status === "analyzed" ? -1 : 1;
      if (a.status === "analyzed" && Math.abs(b.r) !== Math.abs(a.r)) return Math.abs(b.r) - Math.abs(a.r);
      return a.aIndex - b.aIndex || a.bIndex - b.bIndex;
    });

    return {
      method: "pearson",
      minPairs: MIN_PAIRS,
      maxColumns: MAX_COLUMNS,
      measureCount: measures.length,
      columns: used.map((column) => ({ index: column.index, name: column.name })),
      skippedColumns,
      pairs,
      analyzedCount: pairs.filter((pair) => pair.status === "analyzed").length,
      skippedCount: pairs.filter((pair) => pair.status === "skipped").length,
    };
  }
}
