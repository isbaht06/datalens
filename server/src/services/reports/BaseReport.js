import { ReportComponent } from "./ReportComponent.js";
import { COLORS } from "./pdfWriter.js";
import { formatDateTime, formatInteger, pdfText } from "./reportFormat.js";

// The CONCRETE COMPONENT of the Decorator pattern: the part every report has, whatever sections
// were chosen. It writes the title block (report title, creation date, source dataset name and
// dimensions, analysis version). Section decorators wrap it and add their sections after it.
export class BaseReport extends ReportComponent {
  get sections() {
    return [];
  }

  render({ writer, record, analysis, title, generatedAt, hasUnsupportedText }) {
    const { doc } = writer;
    doc.setFillColor(...COLORS.primary).rect(writer.left, writer.y, 6, 52, "F"); // accent bar
    doc.setFont("helvetica", "bold").setFontSize(22).setTextColor(...COLORS.ink);
    const titleLines = doc.splitTextToSize(pdfText(title), writer.width - 18).slice(0, 2);
    titleLines.forEach((line, index) => doc.text(line, writer.left + 16, writer.y + 22 + index * 26));
    writer.y += 24 + titleLines.length * 26;
    writer.paragraph("DataLens analysis report", { size: 10, color: COLORS.primary, bold: true, after: 10, indent: 16 });

    writer.statCards(
      [
        { label: "Source dataset", value: record.originalName },
        { label: "Size", value: `${formatInteger(record.rowCount)} rows x ${formatInteger(record.columnCount)} columns` },
        { label: "Analysis version", value: `v${analysis.version}` },
        { label: "Report created", value: formatDateTime(generatedAt) },
      ],
      2,
    );
    if (record.sheetName) writer.paragraph(`Worksheet: ${record.sheetName}`, { size: 9, color: COLORS.note, after: 2 });
    writer.paragraph(
      `All figures come from the saved analysis (version ${analysis.version}, run ${formatDateTime(analysis.computedAt)}) of the uploaded file. Nothing in this report is estimated or predicted.`,
      { size: 8.5, color: COLORS.note, after: 4 },
    );
    if (hasUnsupportedText) {
      writer.paragraph("Some text in the data (for example non-Latin letters) cannot be drawn in this PDF and appears as '?'.", {
        size: 8.5,
        color: COLORS.note,
        after: 4,
      });
    }
    writer.gap(8);
  }
}
