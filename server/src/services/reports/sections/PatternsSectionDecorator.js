import { SectionDecorator } from "../SectionDecorator.js";
import { COLORS } from "../pdfWriter.js";
import { DASH, formatInteger, formatNumber, formatPercent, reasonText } from "../reportFormat.js";

// Section "Patterns & Trends": category frequencies and group comparisons (CategoryPatternStrategy),
// Pearson correlations (CorrelationStrategy) and time trends (TrendStrategy), all from the saved
// analysis. Everything is descriptive: no forecast, no cause (correlation is not causation).
export class PatternsSectionDecorator extends SectionDecorator {
  get key() {
    return "patterns";
  }

  renderSection({ writer, analysis }) {
    const { patterns, correlations, trends } = analysis.results;
    writer.sectionHeading("Patterns & Trends");

    // ---- categories ----
    writer.subheading("Most common categories");
    if (patterns.categories.length === 0) {
      writer.paragraph("No category column suits a frequency comparison (it needs 2 to 25 different values).", { size: 9.5 });
    }
    for (const category of patterns.categories) {
      writer.paragraph(`${category.name} - ${formatInteger(category.distinctCount)} different values in ${formatInteger(category.validCount)} rows`, { size: 9.5, bold: true, after: 3 });
      writer.table({
        head: ["Value", "Rows", "Share"],
        body: category.topValues.map((top) => [top.value, formatInteger(top.count), formatPercent(top.percent)]),
        columnStyles: { 1: { halign: "right", cellWidth: 70 }, 2: { halign: "right", cellWidth: 70 } },
      });
      if (category.otherCount > 0) writer.paragraph(`${formatInteger(category.otherCount)} more rows have values outside this top list.`, { size: 8.5, color: COLORS.note });
    }

    // ---- group comparisons ----
    const comparisons = patterns.comparisons.filter((item) => item.status === "analyzed");
    if (comparisons.length > 0) {
      writer.subheading("Group comparisons (average per category)");
      writer.table({
        head: ["Category", "Measure", "Groups", "Highest group (average)", "Lowest group (average)", "Overall average"],
        body: comparisons.map((item) => [
          item.categoryName,
          item.measureName,
          formatInteger(item.groupCount),
          `${item.highest.value} (${formatNumber(item.highest.mean)})`,
          `${item.lowest.value} (${formatNumber(item.lowest.mean)})`,
          formatNumber(item.overallMean),
        ]),
        columnStyles: { 2: { halign: "right" }, 5: { halign: "right" } },
        fontSize: 7.5,
      });
      const skipped = patterns.comparisons.filter((item) => item.status === "skipped");
      if (skipped.length > 0) writer.note(`${skipped.length} comparison(s) were skipped: ${reasonText(skipped[0].reason)}.`);
      if (patterns.omittedCombinations > 0) writer.note(`${formatInteger(patterns.omittedCombinations)} more category/measure combinations exist; use the Visualizations tab to explore them.`);
    }

    // ---- correlations ----
    writer.subheading("Correlations between numeric columns");
    const pairs = correlations.pairs.filter((pair) => pair.status === "analyzed");
    if (pairs.length === 0) {
      writer.paragraph(
        correlations.measureCount < 2 ? "Correlation needs at least two numeric columns, and this dataset has fewer." : "No pair of numeric columns had enough data to compare.",
        { size: 9.5 },
      );
    } else {
      writer.table({
        head: ["Column A", "Column B", "Row pairs", "Pearson r", "Strength", "Direction"],
        body: pairs.map((pair) => [pair.aName, pair.bName, formatInteger(pair.n), formatNumber(Number(pair.r.toFixed(4))), pair.strength, pair.direction]),
        columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } },
      });
    }
    const skippedPairs = correlations.pairs.filter((pair) => pair.status === "skipped");
    if (skippedPairs.length > 0) writer.note(`${skippedPairs.length} pair(s) were skipped, for example because ${reasonText(skippedPairs[0].reason)}.`);
    writer.note("A correlation describes how two columns move together in this data. It does not show that one causes the other, and extreme values can distort it.");

    // ---- trends ----
    writer.subheading("Trends over time");
    if (trends.status === "unsupported" || trends.dateColumns.length === 0) {
      writer.paragraph(`No time trend could be calculated: ${reasonText(trends.reason)}.`, { size: 9.5 });
      return;
    }
    for (const dateColumn of trends.dateColumns) {
      if (dateColumn.status !== "analyzed") {
        writer.paragraph(`${dateColumn.name}: not analyzed - ${reasonText(dateColumn.reason)}.`, { size: 9 });
        continue;
      }
      writer.paragraph(`By ${dateColumn.name} - per ${dateColumn.granularity}, ${dateColumn.firstPeriod} to ${dateColumn.lastPeriod} (${formatInteger(dateColumn.populatedPeriods)} periods with data)`, { size: 9.5, bold: true, after: 3 });
      writer.table({
        head: ["Series", "First period", "Last period", "Change", "Change %", "Direction"],
        body: dateColumn.series.map((series) =>
          series.status === "analyzed"
            ? [series.label, formatNumber(series.trend.firstValue), formatNumber(series.trend.lastValue), formatNumber(series.trend.change), series.trend.changePercent === null ? DASH : formatPercent(series.trend.changePercent), series.trend.direction]
            : [series.label, DASH, DASH, DASH, DASH, `not analyzed (${reasonText(series.reason)})`],
        ),
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
        fontSize: 7.5,
      });
      if (dateColumn.emptyPeriods > 0) writer.note(`${formatInteger(dateColumn.emptyPeriods)} period(s) have no rows; they are treated as gaps, never as zero.`);
    }
    writer.note("Trends describe what happened in this file. They are not forecasts. 'rising' or 'falling' needs a steady pattern over the periods; otherwise the direction is 'unclear'.");
  }
}
