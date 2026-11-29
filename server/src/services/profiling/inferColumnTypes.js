import { isMissingValue } from "../../utils/missingValues.js";

// Conservative column type inference (decision D44). It reads the real parsed values and
// never changes them. Types: "numeric", "identifier", "date", "boolean", "categorical",
// or null when every cell is missing (unknown).
//
// Rules (a column gets a type only if EVERY non-missing value fits it, the 100% rule):
//   boolean      native booleans, or the text true/false in any case. yes/no, Y/N, 0/1 are not.
//   date         ISO only: YYYY-MM-DD or YYYY/MM/DD (same separator twice), optionally followed
//                by T or a space and HH:MM[:SS[.fraction]] with an optional Z or +HH:MM offset.
//                Calendar dates and times are checked strictly (leap years, hour 0-23, ...).
//                DD/MM/YYYY and MM/DD/YYYY are ambiguous, so those columns stay categorical.
//   numeric      native finite numbers, or plain text numbers (12, -3.5, .5, 1e3).
//                1,234  12%  $5 are NOT numeric (the comma may be a separator or a decimal).
//   identifier   a column that WOULD be numeric but looks like a label, not a measure. It is
//                chosen by the column name (id, code, zip, phone, cnic ...), or by a value with
//                a leading zero (007), or an integer with more than 15 digits.
//                HEURISTIC: a real count written as 007 would be misclassified, and a numeric
//                column genuinely named "Code" is treated as an identifier.
//   categorical  everything else.
// Precedence: boolean, then date, then numeric/identifier, then categorical.
//
// Identifiers must NOT enter means, quartiles, outliers or correlations: use isNumericMeasure().

const TRUE_FALSE = /^(true|false)$/i;
const PLAIN_NUMBER = /^[-+]?(?:\d+(?:\.\d+)?|\d+\.|\.\d+)(?:[eE][-+]?\d+)?$/;
const LEADING_ZERO_INTEGER = /^0\d+$/; // unsigned: 007, 00123 (but not 0 or 0.5)
const VERY_LONG_INTEGER = /^[-+]?\d{16,}$/; // more than 15 digits
const VERY_LONG_NATIVE = 1e15; // the smallest 16-digit number

// Groups: 1 year, 2 separator, 3 month, 4 day, 5 hour, 6 minute, 7 second, 8 whole zone,
// 9 zone hour, 10 zone minute. \2 forces the same separator twice (no 2024/01-05).
const ISO_DATE =
  /^(\d{4})([-/])(\d{2})\2(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-](\d{2}):?(\d{2}))?)?$/;

// Whole words that mark a column as a label. Names are split into words first, so
// "CustomerID", "order_id" and "Order ID" match, but "Paid", "Valid" or "Android" do not.
const ID_WORDS = new Set([
  "id",
  "code",
  "zip",
  "zipcode",
  "postal",
  "postcode",
  "phone",
  "mobile",
  "cnic",
]);

function isBooleanValue(cell) {
  return (
    typeof cell === "boolean" ||
    (typeof cell === "string" && TRUE_FALSE.test(cell.trim()))
  );
}

function isRealCalendarDate(year, month, day) {
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [
    31,
    leap ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day <= daysInMonth[month - 1];
}

/**
 * Parses an ISO date (same strict rules as type inference) into milliseconds since 1970 UTC,
 * or returns null when the cell is not a valid ISO date. A time zone offset is applied; a
 * date or time WITHOUT an offset is read as UTC, so the result never depends on the server's
 * time zone. Used by type inference (isIsoDateValue) and by the date statistics.
 */
export function parseIsoDate(cell) {
  if (typeof cell !== "string") return null; // numbers (such as Excel serials) are never dates
  const match = ISO_DATE.exec(cell.trim());
  if (!match) return null;
  const [, year, , month, day, hour, minute, second, zone, zoneHour, zoneMinute] =
    match;
  if (!isRealCalendarDate(Number(year), Number(month), Number(day))) return null;
  if (hour !== undefined) {
    if (Number(hour) > 23 || Number(minute) > 59) return null;
    if (second !== undefined && Number(second) > 59) return null;
    if (zoneHour !== undefined && (Number(zoneHour) > 14 || Number(zoneMinute) > 59))
      return null;
  }
  const date = new Date(0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  date.setUTCHours(Number(hour ?? 0), Number(minute ?? 0), Number(second ?? 0), 0);
  let offsetMinutes = 0;
  if (zoneHour !== undefined) {
    offsetMinutes = (Number(zoneHour) * 60 + Number(zoneMinute)) * (zone.startsWith("-") ? -1 : 1);
  }
  return date.getTime() - offsetMinutes * 60000;
}

function isIsoDateValue(cell) {
  return parseIsoDate(cell) !== null;
}

function isNumericValue(cell) {
  if (typeof cell === "number") return Number.isFinite(cell);
  if (typeof cell !== "string") return false;
  const text = cell.trim();
  return PLAIN_NUMBER.test(text) && Number.isFinite(Number(text)); // rejects 1e999
}

// Only called for values that are already numeric.
function hasIdentifierShape(cell) {
  if (typeof cell === "number")
    return Number.isInteger(cell) && Math.abs(cell) >= VERY_LONG_NATIVE;
  const text = cell.trim();
  return LEADING_ZERO_INTEGER.test(text) || VERY_LONG_INTEGER.test(text);
}

function nameLooksLikeId(name) {
  const words = String(name ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2") // CustomerID -> Customer ID
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  return words.some((word) => ID_WORDS.has(word));
}

/**
 * Infers the type of ONE column from its raw values (one pass, stops early when no type fits).
 * @param {Array} values      the column's cells, exactly as parsed
 * @param {string} columnName the working column name (used only for the identifier rule)
 * @returns {"numeric"|"identifier"|"date"|"boolean"|"categorical"|null}
 */
export function inferColumnType(values, columnName = "") {
  let seen = 0;
  let couldBeBoolean = true;
  let couldBeDate = true;
  let couldBeNumber = true;
  let identifierShape = false;

  for (const cell of values) {
    if (isMissingValue(cell)) continue; // missing cells never decide the type
    seen += 1;
    if (couldBeBoolean && !isBooleanValue(cell)) couldBeBoolean = false;
    if (couldBeDate && !isIsoDateValue(cell)) couldBeDate = false;
    if (couldBeNumber) {
      if (!isNumericValue(cell)) couldBeNumber = false;
      else if (!identifierShape && hasIdentifierShape(cell))
        identifierShape = true;
    }
    if (!couldBeBoolean && !couldBeDate && !couldBeNumber) break; // categorical
  }

  if (seen === 0) return null; // every cell missing: unknown
  if (couldBeBoolean) return "boolean";
  if (couldBeDate) return "date";
  if (couldBeNumber)
    return identifierShape || nameLooksLikeId(columnName)
      ? "identifier"
      : "numeric";
  return "categorical";
}

/**
 * Returns a copy of the parsed columns with a `type` added to each. Rows are read by
 * column.index. Neither the columns nor the rows are modified. With no rows, every type
 * is null (unknown), which is also what datasets saved before Step 9 have.
 */
export function inferColumnTypes(columns, rows = []) {
  return columns.map((column) => ({
    ...column,
    type: inferColumnType(
      rows.map((row) => row[column.index]),
      column.name,
    ),
  }));
}

/**
 * True only for columns that are real measures. Day 5-7 analysis (mean, SD, quartiles,
 * IQR outliers, correlation, histograms) must use this, so identifiers are excluded.
 */
export function isNumericMeasure(column) {
  return column?.type === "numeric";
}
