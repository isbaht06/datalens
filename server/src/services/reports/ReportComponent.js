// DECORATOR PATTERN (Day 11, decision D6): the common interface of the report.
//
// A report is built like layers of wrapping paper. The innermost layer is the BaseReport (title
// block). Every optional section (Overview, Statistics, ...) is a SectionDecorator that wraps
// another ReportComponent: when asked to render, it lets the wrapped report render first and then
// adds its own section. Which decorators are put around the base report is decided by what the
// user ticked, so one small class per section replaces a pile of if-statements.
//
// JavaScript has no abstract classes, so "abstract" is simulated (same as AnalysisStrategy and
// ChartStrategy).
export class ReportComponent {
  constructor() {
    if (new.target === ReportComponent) {
      throw new TypeError("ReportComponent is abstract and cannot be created directly.");
    }
  }

  /**
   * Draws this part of the report (and everything it wraps) into the PDF.
   * @param {object} context  { writer, record, analysis, title, generatedAt, charts, aiSummary, ... }
   */
  render() {
    throw new Error(`${this.constructor.name} must implement render(context).`);
  }

  /** Keys of the sections this report contains, in the order they are drawn. */
  get sections() {
    throw new Error(`${this.constructor.name} must implement the "sections" getter.`);
  }
}
