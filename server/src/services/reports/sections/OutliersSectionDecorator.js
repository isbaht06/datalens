import { SectionDecorator } from "../SectionDecorator.js";
import { formatInteger, formatNumber, formatPercent, reasonText } from "../reportFormat.js";

// Section "Outliers": potential anomalies found with the IQR rule (OutlierIqrStrategy, Day 6).
export class OutliersSectionDecorator extends SectionDecorator {
  get key() {
    return "outliers";
  }

  renderSection({ writer, analysis }) {
    const { outliers } = analysis.results;
    writer.sectionHeading("Outliers");
    writer.paragraph(
      `A value is a potential outlier when it is below Q1 - ${outliers.multiplier} x IQR or above Q3 + ${outliers.multiplier} x IQR (IQR = Q3 - Q1). ${formatInteger(outliers.totalOutliers)} potential outlier value(s) were found in ${formatInteger(outliers.columnsWithOutliers)} of ${formatInteger(outliers.analyzedCount)} numeric column(s) analyzed.`,
      { size: 9, after: 8 },
    );

    const analyzed = outliers.columns.filter((column) => column.status === "analyzed");
    if (analyzed.length > 0) {
      writer.table({
        head: ["Column", "Valid", "Q1", "Q3", "IQR", "Lower fence", "Upper fence", "Low", "High", "Share"],
        body: analyzed.map((c) => [c.name, formatInteger(c.validCount), formatNumber(c.q1), formatNumber(c.q3), formatNumber(c.iqr), formatNumber(c.lowerFence), formatNumber(c.upperFence), formatInteger(c.lowCount), formatInteger(c.highCount), formatPercent(c.outlierPercent)]),
        columnStyles: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, { halign: "right" }])),
        fontSize: 7.5,
      });
    } else {
      writer.paragraph("No numeric column could be checked for outliers.", { size: 9.5 });
    }

    for (const column of analyzed.filter((c) => c.outlierCount > 0)) {
      writer.subheading(`${column.name}: most extreme values`);
      writer.table({
        head: ["Row", "Value", "Side"],
        body: column.examples.map((example) => [formatInteger(example.rowNumber), formatNumber(example.value), example.side === "high" ? "above the upper fence" : "below the lower fence"]),
        columnStyles: { 0: { cellWidth: 60, halign: "right" }, 1: { halign: "right" } },
      });
      if (column.outlierCount > column.examples.length) writer.paragraph(`Showing ${column.examples.length} of ${formatInteger(column.outlierCount)}.`, { size: 8.5 });
    }

    const skipped = outliers.columns.filter((column) => column.status === "skipped");
    if (skipped.length > 0) {
      writer.paragraph(`Not checked: ${skipped.map((column) => `${column.name} (${reasonText(column.reason)})`).join("; ")}.`, { size: 9 });
    }
    writer.note("Outliers are unusual values worth a look, not errors. The data was not changed and no value was removed.");
  }
}
