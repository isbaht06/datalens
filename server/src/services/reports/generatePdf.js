import { composeReport } from "./composeReport.js";
import { PdfWriter } from "./pdfWriter.js";
import { containsUnsupportedText } from "./reportFormat.js";

/**
 * Builds the PDF in memory: composes the decorated report, lets it draw itself, adds the footers.
 * Pure (no database, no files), so it is easy to test with a hand-made context.
 * @param {object} input
 * @param {string} input.title
 * @param {string[]} input.sections  validated section keys
 * @param {object} input.record  dataset metadata plus `columns` ({index, name, type})
 * @param {object} input.analysis  { version, computedAt, results }
 * @param {Date} input.generatedAt
 * @param {object[]} [input.charts]  charts built by the ChartBuilder (needed for the "charts" section)
 * @param {object|null} [input.aiSummary]  { answer, groundedFacts, limitations, model } (needed for "aiSummary")
 * @returns {{buffer: Buffer, pageCount: number, sections: string[]}}
 */
export function generatePdf({ title, sections, record, analysis, generatedAt, charts = [], aiSummary = null }) {
  const report = composeReport(sections);
  const writer = new PdfWriter({ title });
  // Text the PDF fonts cannot draw is replaced by "?"; the title block says so when it happens.
  const hasUnsupportedText = containsUnsupportedText(
    JSON.stringify([title, record.originalName, record.sheetName, record.columns, analysis.results, aiSummary]),
  );
  report.render({ writer, record, analysis, title, generatedAt, charts, aiSummary, hasUnsupportedText });
  const { buffer, pageCount } = writer.finish();
  return { buffer, pageCount, sections: report.sections };
}
