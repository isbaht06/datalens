import { isNumericMeasure } from "../../profiling/inferColumnTypes.js";
import { TREND_MIN_PERIODS, describeTrend } from "../patternMath.js";
import { buildTimeSeries, resolveGranularity } from "../timeSeries.js";
import { AnalysisStrategy } from "./AnalysisStrategy.js";

// Concrete strategy (FR-05): date-based trends (decision D58).
//
//  - Needs a column typed "date". Without one the result is { status: "unsupported" } with a
//    reason; no trend is invented. At most 2 date columns are used (the rest: COLUMN_LIMIT).
//  - For each date column the rows are grouped into calendar periods (timeSeries.js, shared
//    with the line chart): day, month or year, chosen from the date span, in UTC.
//  - Series: the number of records per period, plus the AVERAGE of up to 5 numeric measures.
//    Rows with a missing measure are skipped for that measure only.
//  - Periods without data are gaps (null). They are NEVER turned into zero, and the trend is
//    fitted on the real calendar position of each period.
//  - A series needs at least 4 periods with data (INSUFFICIENT_PERIODS), see describeTrend()
//    for the direction rules. A trend DESCRIBES past data; it is not a forecast.

export const MAX_DATE_COLUMNS = 2;
export const MAX_MEASURES = 5;

function buildSeries({ key, label, measureIndex, aggregation, series }) {
  const dataPoints = series.points.filter((point) => point.value !== null);
  const enough = dataPoints.length >= TREND_MIN_PERIODS;
  return {
    key,
    label,
    measureIndex,
    aggregation,
    populatedPeriods: dataPoints.length,
    usedRecords: series.usedRecords,
    status: enough ? "analyzed" : "skipped",
    reason: enough ? null : "INSUFFICIENT_PERIODS",
    trend: enough
      ? describeTrend(
          dataPoints.map((point) => point.offset),
          dataPoints.map((point) => point.value),
        )
      : null,
    points: series.points.map(({ period, value, count }) => ({ period, value, count })),
  };
}

function analyzeDateColumn(dateColumn, measures, rows) {
  const base = { index: dateColumn.index, name: dateColumn.name };
  const resolved = resolveGranularity(rows, dateColumn);
  if (!resolved) return { ...base, status: "skipped", reason: "NO_VALID_DATES" };

  const counts = buildTimeSeries({ rows, dateColumn, valueColumn: null, aggregation: "count", granularity: resolved.granularity });
  if (counts.tooManyPeriods) {
    return { ...base, status: "skipped", reason: "TOO_MANY_PERIODS", granularity: resolved.granularity };
  }
  if (counts.populatedCount < TREND_MIN_PERIODS) {
    return {
      ...base,
      status: "skipped",
      reason: "INSUFFICIENT_PERIODS",
      granularity: resolved.granularity,
      populatedPeriods: counts.populatedCount,
    };
  }

  const series = [
    buildSeries({ key: "count", label: "Number of records", measureIndex: null, aggregation: "count", series: counts }),
  ];
  for (const measure of measures) {
    const measureSeries = buildTimeSeries({
      rows,
      dateColumn,
      valueColumn: measure,
      aggregation: "mean",
      granularity: resolved.granularity,
    });
    if (measureSeries.populatedCount === 0) continue; // this measure has no values on dated rows
    series.push(
      buildSeries({
        key: `mean:${measure.index}`,
        label: `Average of ${measure.name}`,
        measureIndex: measure.index,
        aggregation: "mean",
        series: measureSeries,
      }),
    );
  }

  return {
    ...base,
    status: "analyzed",
    granularity: resolved.granularity,
    granularityMode: resolved.mode,
    validDates: resolved.validDates,
    firstPeriod: counts.firstPeriod,
    lastPeriod: counts.lastPeriod,
    populatedPeriods: counts.populatedCount,
    emptyPeriods: counts.emptyPeriods,
    emptyPeriodsListed: counts.listsEmptyPeriods,
    series,
  };
}

export class TrendStrategy extends AnalysisStrategy {
  get key() {
    return "trends";
  }

  analyze({ columns, rows }) {
    const dateColumns = columns.filter((column) => column.type === "date");
    const measures = columns.filter(isNumericMeasure);
    const base = { minPeriods: TREND_MIN_PERIODS, isForecast: false };

    if (dateColumns.length === 0) {
      return { ...base, status: "unsupported", reason: "NO_DATE_COLUMN", dateColumns: [], skippedColumns: [] };
    }

    const used = dateColumns.slice(0, MAX_DATE_COLUMNS);
    const usedMeasures = measures.slice(0, MAX_MEASURES);
    const entries = used.map((column) => analyzeDateColumn(column, usedMeasures, rows));
    return {
      ...base,
      status: entries.some((entry) => entry.status === "analyzed") ? "ok" : "unsupported",
      reason: entries.some((entry) => entry.status === "analyzed") ? null : "NO_USABLE_DATE_COLUMN",
      measureCount: measures.length,
      omittedMeasures: measures.length - usedMeasures.length,
      dateColumns: entries,
      skippedColumns: dateColumns
        .slice(MAX_DATE_COLUMNS)
        .map((column) => ({ index: column.index, name: column.name, reason: "COLUMN_LIMIT" })),
    };
  }
}
