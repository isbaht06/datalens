import { parseIsoDate } from "../profiling/inferColumnTypes.js";
import { aggregate } from "./aggregation.js";
import { readNumber } from "./cellValues.js";

// Groups dated rows into calendar periods. Used by BOTH the trend strategy and the line chart,
// so a trend table and a line chart of the same column show the same numbers (decision D58).
//
// Rules:
//  - Dates are the ISO dates of type inference (D44), bucketed in UTC (no server time zone).
//  - Granularity "auto": day when the dates span at most 62 days, month up to 1,100 days,
//    otherwise year. It is decided from ALL valid dates in the column.
//  - A period with no records is a GAP (value null). It is never turned into a zero.
//  - Empty periods inside the range are listed only when the range has at most 1,000 periods.

export const GRANULARITIES = Object.freeze(["day", "month", "year"]);
export const MAX_POPULATED_PERIODS = 500;
export const MAX_LISTED_PERIODS = 1000;
const MS_PER_DAY = 86400000;
const pad = (number, length) => String(number).padStart(length, "0");

export function chooseGranularity(spanDays) {
  if (spanDays <= 62) return "day";
  if (spanDays <= 1100) return "month";
  return "year";
}

/** Whole-number position of a time on the calendar of the given granularity (UTC). */
export function periodIndex(ms, granularity) {
  if (granularity === "day") return Math.floor(ms / MS_PER_DAY);
  const date = new Date(ms);
  if (granularity === "month") return date.getUTCFullYear() * 12 + date.getUTCMonth();
  return date.getUTCFullYear();
}

/** Label of a period: 2024-01-05, 2024-01 or 2024. */
export function periodLabel(index, granularity) {
  if (granularity === "day") return new Date(index * MS_PER_DAY).toISOString().slice(0, 10);
  if (granularity === "month") return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1, 2)}`;
  return pad(index, 4);
}

/**
 * Picks the granularity for a date column.
 * @param {string|null} requested  "day" | "month" | "year", or null/"auto" for the automatic rule
 * @returns {{granularity: string, mode: "auto"|"manual", validDates: number}|null}
 *   null when the column has no valid date at all
 */
export function resolveGranularity(rows, dateColumn, requested = null) {
  let first = null;
  let last = null;
  let validDates = 0;
  for (const row of rows) {
    const time = parseIsoDate(row[dateColumn.index]);
    if (time === null) continue;
    validDates += 1;
    if (first === null || time < first) first = time;
    if (last === null || time > last) last = time;
  }
  if (validDates === 0) return null;
  if (requested && requested !== "auto") return { granularity: requested, mode: "manual", validDates };
  return { granularity: chooseGranularity((last - first) / MS_PER_DAY), mode: "auto", validDates };
}

/**
 * Aggregates rows into periods.
 * @param {{rows: Array[], dateColumn: {index:number}, valueColumn: {index:number}|null,
 *   aggregation: string, granularity: string}} options
 *   valueColumn null means "count the records" (aggregation must be "count").
 * @returns {{tooManyPeriods: boolean, populatedCount: number, ...}} points are
 *   { period, offset, value, count }; offset is the calendar distance from the first period.
 */
export function buildTimeSeries({ rows, dateColumn, valueColumn, aggregation, granularity }) {
  const periods = new Map(); // period index -> { count, values }
  let usedRecords = 0;
  for (const row of rows) {
    const time = parseIsoDate(row[dateColumn.index]);
    if (time === null) continue;
    let value = null;
    if (valueColumn) {
      value = readNumber(row[valueColumn.index]);
      if (value === null) continue; // a missing measure is skipped, never counted as zero
    }
    const key = periodIndex(time, granularity);
    if (!periods.has(key)) periods.set(key, { count: 0, values: [] });
    const entry = periods.get(key);
    entry.count += 1;
    if (value !== null) entry.values.push(value);
    usedRecords += 1;
  }

  const populated = [...periods.keys()].sort((a, b) => a - b);
  const result = {
    granularity,
    usedRecords,
    skippedRecords: rows.length - usedRecords,
    populatedCount: populated.length,
    tooManyPeriods: populated.length > MAX_POPULATED_PERIODS,
    emptyPeriods: 0,
    listsEmptyPeriods: false,
    firstPeriod: null,
    lastPeriod: null,
    points: [],
  };
  if (populated.length === 0 || result.tooManyPeriods) return result;

  const firstIndex = populated[0];
  const lastIndex = populated[populated.length - 1];
  const calendarLength = lastIndex - firstIndex + 1;
  result.emptyPeriods = calendarLength - populated.length;
  result.listsEmptyPeriods = calendarLength <= MAX_LISTED_PERIODS;
  result.firstPeriod = periodLabel(firstIndex, granularity);
  result.lastPeriod = periodLabel(lastIndex, granularity);

  const indexes = result.listsEmptyPeriods
    ? Array.from({ length: calendarLength }, (_, i) => firstIndex + i)
    : populated;
  result.points = indexes.map((index) => {
    const entry = periods.get(index);
    const value = entry ? aggregate(valueColumn ? entry.values : [entry.count], valueColumn ? aggregation : "sum") : null;
    return { period: periodLabel(index, granularity), offset: index - firstIndex, value, count: entry ? entry.count : 0 };
  });
  return result;
}
