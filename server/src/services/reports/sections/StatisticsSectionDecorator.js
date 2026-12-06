import { SectionDecorator } from "../SectionDecorator.js";
import { DASH, formatInteger, formatNumber, formatPercent } from "../reportFormat.js";

// Section "Statistics": one table per kind of column, straight from the saved statistics result
// (Day 5). Numbers are shown as stored; nothing is recalculated here.
export class StatisticsSectionDecorator extends SectionDecorator {
  get key() {
    return "statistics";
  }

  renderSection({ writer, analysis }) {
    const { statistics } = analysis.results;
    writer.sectionHeading("Statistics");
    writer.paragraph(
      `Calculated from ${formatInteger(statistics.rowCount)} rows and ${formatInteger(statistics.columnCount)} columns. Blank cells and the placeholders NA, N/A, NULL and NaN count as missing and are left out of every statistic.`,
      { size: 9, after: 8 },
    );

    const ofKind = (kind) => statistics.columns.filter((column) => column.details?.kind === kind);
    const base = (column) => [column.name, formatInteger(column.validCount), formatInteger(column.missingCount)];
    const right = (from, to) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, { halign: "right" }]));

    const numeric = ofKind("numeric");
    if (numeric.length > 0) {
      writer.subheading("Numeric columns");
      writer.table({
        head: ["Column", "Valid", "Missing", "Min", "Max", "Mean", "Median", "Std dev", "Q1", "Q3"],
        body: numeric.map((c) => [...base(c), ...["min", "max", "mean", "median", "stdDev", "q1", "q3"].map((key) => formatNumber(c.details[key]))]),
        columnStyles: right(1, 9),
        fontSize: 7.5,
      });
      writer.note("Std dev is the sample standard deviation (n - 1). Q1 and Q3 are the 25th and 75th percentiles (linear interpolation, like Excel's QUARTILE.INC).");
    }

    const categorical = ofKind("categorical");
    if (categorical.length > 0) {
      writer.subheading("Category columns");
      writer.table({
        head: ["Column", "Valid", "Missing", "Distinct", "Most common values (count)"],
        body: categorical.map((c) => [
          ...base(c),
          formatInteger(c.details.distinctCount),
          c.details.topValues.slice(0, 3).map((top) => `${top.value} (${formatInteger(top.count)}, ${formatPercent(top.percent, 0)})`).join(", ") || DASH,
        ]),
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
      });
    }

    const dates = ofKind("date");
    if (dates.length > 0) {
      writer.subheading("Date columns");
      writer.table({
        head: ["Column", "Valid", "Missing", "Earliest", "Latest", "Span (days)"],
        body: dates.map((c) => [...base(c), c.details.earliest, c.details.latest, formatNumber(c.details.spanDays)]),
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 5: { halign: "right" } },
      });
    }

    const booleans = ofKind("boolean");
    if (booleans.length > 0) {
      writer.subheading("True/false columns");
      writer.table({
        head: ["Column", "Valid", "Missing", "True", "False"],
        body: booleans.map((c) => [...base(c), formatInteger(c.details.trueCount), formatInteger(c.details.falseCount)]),
        columnStyles: right(1, 4),
      });
    }

    const identifiers = ofKind("identifier");
    if (identifiers.length > 0) {
      writer.subheading("Identifier columns");
      writer.table({
        head: ["Column", "Valid", "Missing", "Distinct values", "All values different"],
        body: identifiers.map((c) => [...base(c), formatInteger(c.details.distinctCount), c.details.isUnique ? "Yes" : "No"]),
        columnStyles: right(1, 3),
      });
      writer.note("IDs, codes and phone numbers are counted but not averaged: a mean of identifiers has no meaning.");
    }

    const empty = statistics.columns.filter((column) => !column.details || column.details.kind === "empty");
    if (empty.length > 0) {
      writer.paragraph(`Columns with no usable values: ${empty.map((column) => column.name).join(", ")}.`, { size: 9 });
    }
  }
}
