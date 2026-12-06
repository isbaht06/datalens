import { BaseReport } from "./BaseReport.js";
import { AiSummarySectionDecorator } from "./sections/AiSummarySectionDecorator.js";
import { ChartsSectionDecorator } from "./sections/ChartsSectionDecorator.js";
import { OutliersSectionDecorator } from "./sections/OutliersSectionDecorator.js";
import { OverviewSectionDecorator } from "./sections/OverviewSectionDecorator.js";
import { PatternsSectionDecorator } from "./sections/PatternsSectionDecorator.js";
import { QualitySectionDecorator } from "./sections/QualitySectionDecorator.js";
import { StatisticsSectionDecorator } from "./sections/StatisticsSectionDecorator.js";
import { SECTION_KEYS } from "./reportRequest.js";

// Which decorator class draws which section.
const DECORATORS = {
  overview: OverviewSectionDecorator,
  statistics: StatisticsSectionDecorator,
  quality: QualitySectionDecorator,
  patterns: PatternsSectionDecorator,
  outliers: OutliersSectionDecorator,
  charts: ChartsSectionDecorator,
  aiSummary: AiSummarySectionDecorator,
};

/**
 * DECORATOR PATTERN, the client of the pattern: starts with the BaseReport and wraps it in one
 * decorator per selected section, always in the fixed report order (SECTION_KEYS), whatever order
 * the keys were given in. Returns the outermost ReportComponent; render() on it draws everything.
 * @param {string[]} sectionKeys  already validated by parseReportBody()
 */
export function composeReport(sectionKeys) {
  const selected = new Set(sectionKeys);
  let report = new BaseReport();
  for (const key of SECTION_KEYS) {
    if (selected.has(key)) report = new DECORATORS[key](report);
  }
  return report;
}
