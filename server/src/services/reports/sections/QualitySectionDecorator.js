import { SectionDecorator } from "../SectionDecorator.js";
import { COLORS } from "../pdfWriter.js";
import { DASH, formatInteger, formatPercent } from "../reportFormat.js";

// Section "Data Quality": missing values and exact duplicate rows, from the saved results of the
// MissingValuesStrategy and DuplicateRowsStrategy (Day 6).
export class QualitySectionDecorator extends SectionDecorator {
  get key() {
    return "quality";
  }

  renderSection({ writer, analysis }) {
    const { missing, duplicates } = analysis.results;
    writer.sectionHeading("Data Quality");

    writer.subheading("Missing values");
    writer.statCards([
      { label: "Cells in total", value: formatInteger(missing.totalCells) },
      { label: "Missing cells", value: `${formatInteger(missing.missingCells)} (${formatPercent(missing.missingPercent)})`, color: missing.missingCells > 0 ? COLORS.error : COLORS.success },
      { label: "Rows with a missing cell", value: formatInteger(missing.rowsWithMissing) },
      { label: "Complete rows", value: formatInteger(missing.completeRows) },
    ]);
    const withMissing = missing.columns.filter((column) => column.missingCount > 0);
    if (withMissing.length === 0) {
      writer.paragraph("No missing values were found in any column.", { size: 9.5 });
    } else {
      writer.table({
        head: ["Column", "Missing cells", "Share of the column"],
        body: withMissing.map((column) => [column.name, formatInteger(column.missingCount), formatPercent(column.missingPercent)]),
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } },
      });
      if (missing.worstRows.length > 0) {
        writer.paragraph(`Rows with the most missing cells: ${missing.worstRows.map((row) => `row ${row.rowNumber} (${row.missingCount})`).join(", ")}.`, { size: 9 });
      }
    }
    writer.note("Missing means a blank cell or one of the placeholders NA, N/A, NULL, NaN. The source data is never changed or filled in.");

    writer.subheading("Duplicate rows");
    writer.statCards([
      { label: "Duplicate rows", value: formatInteger(duplicates.duplicateCount), color: duplicates.duplicateCount > 0 ? COLORS.error : COLORS.success },
      { label: "Share of all rows", value: formatPercent(duplicates.duplicatePercent) },
      { label: "Unique rows", value: formatInteger(duplicates.uniqueRowCount) },
      { label: "Groups of repeated rows", value: formatInteger(duplicates.repeatedRowGroups) },
    ]);
    if (duplicates.examples.length > 0) {
      writer.table({
        head: ["Row", "Same as row", "Values"],
        body: duplicates.examples.map((example) => [formatInteger(example.rowNumber), formatInteger(example.duplicateOfRow), example.values.map((value) => (value === null || value === "" ? DASH : value)).join("  |  ")]),
        columnStyles: { 0: { cellWidth: 40, halign: "right" }, 1: { cellWidth: 62, halign: "right" } },
      });
      if (duplicates.duplicateCount > duplicates.examples.length) {
        writer.paragraph(`Showing the first ${duplicates.examples.length} of ${formatInteger(duplicates.duplicateCount)} duplicate rows.`, { size: 9 });
      }
    } else {
      writer.paragraph("No exact duplicate rows were found.", { size: 9.5 });
    }
    writer.note("Two rows are duplicates when every cell is equal after trimming spaces (letter case matters). The first occurrence is not counted as a duplicate.");
  }
}
