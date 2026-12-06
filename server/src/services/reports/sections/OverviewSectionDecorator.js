import { SectionDecorator } from "../SectionDecorator.js";
import { COLORS } from "../pdfWriter.js";
import { DASH, TYPE_LABELS, formatBytes, formatDateTime, formatInteger, formatPercent, typeLabel } from "../reportFormat.js";

// Section "Overview": the dataset at a glance. Uses the dataset record and, when the saved
// analysis has them, the headline data-quality counts.
export class OverviewSectionDecorator extends SectionDecorator {
  get key() {
    return "overview";
  }

  renderSection({ writer, record, analysis }) {
    const { results } = analysis;
    writer.sectionHeading("Overview");

    const cards = [
      { label: "Rows", value: formatInteger(record.rowCount) },
      { label: "Columns", value: formatInteger(record.columnCount) },
      { label: "File type", value: String(record.fileType).toUpperCase() },
      { label: "File size", value: formatBytes(record.sizeBytes) },
    ];
    if (results.missing) cards.push({ label: "Missing cells", value: `${formatInteger(results.missing.missingCells)} (${formatPercent(results.missing.missingPercent)})` });
    if (results.duplicates) cards.push({ label: "Duplicate rows", value: formatInteger(results.duplicates.duplicateCount) });
    if (results.outliers) cards.push({ label: "Potential outliers", value: formatInteger(results.outliers.totalOutliers) });
    if (results.correlations) cards.push({ label: "Correlated pairs", value: formatInteger(results.correlations.analyzedCount) });
    writer.statCards(cards, 4);

    writer.table({
      head: ["Detail", "Value"],
      body: [
        ["File name", record.originalName],
        ["Worksheet", record.sheetName ?? DASH],
        ["Uploaded", formatDateTime(record.createdAt)],
        ["Analysis version", `v${analysis.version}`],
        ["Analysis run", formatDateTime(analysis.computedAt)],
      ],
      columnStyles: { 0: { cellWidth: 120, fontStyle: "bold" } },
    });

    // Column list: the real type of each column, and its missing count when the statistics have it.
    const statsByIndex = new Map((results.statistics?.columns ?? []).map((column) => [column.index, column]));
    const typeCounts = new Map();
    const body = record.columns.map((column) => {
      typeCounts.set(column.type, (typeCounts.get(column.type) ?? 0) + 1);
      const stats = statsByIndex.get(column.index);
      return [String(column.index + 1), column.name, typeLabel(column.type), stats ? formatInteger(stats.missingCount) : DASH];
    });
    writer.subheading("Columns");
    const summary = [...typeCounts.entries()].map(([type, count]) => `${typeLabel(type)}: ${formatInteger(count)}`).join("   |   ");
    writer.paragraph(`Column types - ${summary}`, { size: 9, color: COLORS.note, after: 6 });
    writer.table({
      head: ["#", "Column", "Type", "Missing values"],
      body,
      columnStyles: { 0: { cellWidth: 30 }, 2: { cellWidth: 90 }, 3: { cellWidth: 90, halign: "right" } },
    });
    writer.note(`Types are detected conservatively from every value in the column (${Object.values(TYPE_LABELS).join(", ")}). Identifier columns such as IDs and codes are never used as numeric measures.`);
  }
}
