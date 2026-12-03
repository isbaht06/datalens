// Tabs of the Analysis page and the rules for showing them. Plain functions (node --test).
// The selected tab lives in the URL (?tab=quality), so a reload or shared link keeps it.

export const ANALYSIS_TABS = [
  { id: "statistics", label: "Statistics" },
  { id: "quality", label: "Data Quality" },
  { id: "patterns", label: "Patterns & Trends" },
  { id: "outliers", label: "Outliers" },
  { id: "visualizations", label: "Visualizations" },
];

export const DEFAULT_TAB = "statistics";

/** An unknown or missing ?tab= value falls back to Statistics. */
export function resolveTab(value) {
  return ANALYSIS_TABS.some((tab) => tab.id === value) ? value : DEFAULT_TAB;
}

// Analyses saved on Day 5 only contain `statistics`, and Day 6 ones lack the Day 7 keys. These
// checks let the screen show a "re-run" notice for them instead of failing on missing data.
// The Visualizations tab needs no new keys: charts are calculated on demand from the file.
export const hasQualityResults = (results) => Boolean(results?.missing && results?.duplicates);
export const hasOutlierResults = (results) => Boolean(results?.outliers);
export const hasPatternResults = (results) => Boolean(results?.correlations && results?.trends && results?.patterns);

/** The columns (index, name, type) the Visualization Explorer offers, from the saved statistics. */
export const chartColumns = (results) =>
  (results?.statistics?.columns ?? []).map(({ index, name, type }) => ({ index, name, type }));
