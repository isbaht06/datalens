import * as XLSX from "xlsx";
import { Parser } from "./Parser.js";
import { isBlankRow } from "./rowUtils.js";
import { uploadError } from "../../utils/uploadErrors.js";
import { checkZipSize } from "./zipGuard.js";

// CONCRETE PRODUCT in the Factory Method pattern: reads Excel (.xlsx) workbooks with SheetJS.
// It follows the Parser contract (see Parser.js): it reads only a bounded number of rows and
// reports truncated: true when the worksheet has more data, so nothing is cut silently.

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]; // every real .xlsx is a ZIP archive
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0]; // old .xls, or a password-protected .xlsx

const startsWith = (buffer, bytes) =>
  bytes.every((byte, index) => buffer[index] === byte);
const xlsxError = (detail) =>
  uploadError("INVALID_CONTENT", { fileType: "xlsx", detail });

// Reads the workbook with SheetJS; any failure becomes one friendly INVALID_CONTENT error.
function readWorkbook(buffer, options) {
  try {
    return XLSX.read(buffer, { type: "buffer", ...options });
  } catch {
    throw xlsxError(
      "The workbook could not be read. The file may be damaged or is not a real Excel (.xlsx) workbook.",
    );
  }
}

// Uses the requested worksheet, or the FIRST worksheet when none is requested.
function chooseSheetIndex(sheetNames, requested) {
  if (requested === undefined || requested === null || requested === "")
    return 0;
  const index = sheetNames.indexOf(requested);
  if (index === -1) {
    throw uploadError("SHEET_NOT_FOUND", { sheet: requested });
  }
  return index;
}

const pad = (n) => String(n).padStart(2, "0");

// Excel stores dates as serial numbers. They are converted with plain arithmetic
// (no time zones involved) to ISO text: 2024-01-05, 2024-01-05T14:30:00 or 14:30:00.
function formatExcelDate(serial, date1904) {
  const p = XLSX.SSF.parse_date_code(serial, { date1904 });
  if (!p) return serial;
  const time = `${pad(p.H)}:${pad(p.M)}:${pad(Math.floor(p.S))}`;
  if (serial >= 0 && serial < 1) return time; // time of day only
  const date = `${String(p.y).padStart(4, "0")}-${pad(p.m)}-${pad(p.d)}`;
  return p.H || p.M || p.S ? `${date}T${time}` : date;
}

// Converts one SheetJS cell into a plain value. Formulas give their saved result.
function cellValue(cell, date1904) {
  switch (cell.t) {
    case "n":
      return typeof cell.z === "string" && XLSX.SSF.is_date(cell.z)
        ? formatExcelDate(cell.v, date1904)
        : cell.v;
    case "s":
    case "b":
      return cell.v;
    case "e":
      return cell.w ?? "#ERROR"; // Excel error such as #DIV/0!
    default:
      return null;
  }
}

// Turns a worksheet into rows of values. Rows are sparse in SheetJS, so we rebuild them:
// blank rows stay as [] (the creator removes them) and empty columns on the left are dropped.
function worksheetToRows(ws, date1904) {
  const cells = [];
  for (const address of Object.keys(ws)) {
    if (address[0] === "!") continue; // sheet metadata, not a cell
    const value = cellValue(ws[address], date1904);
    if (value === null || value === undefined) continue;
    const { r, c } = XLSX.utils.decode_cell(address);
    cells.push({ r, c, value });
  }
  if (cells.length === 0) return [];

  const firstColumn = Math.min(...cells.map((cell) => cell.c));
  const lastRow = Math.max(...cells.map((cell) => cell.r));
  const rows = Array.from({ length: lastRow + 1 }, () => []);
  for (const { r, c, value } of cells) rows[r][c - firstColumn] = value;
  // Fill gaps inside a row with null so no row has "holes".
  return rows.map((row) => Array.from(row, (value) => value ?? null));
}

// Applies the D21 limits to the rows that were read (the same rules as CsvParser).
function applyLimits(allRows, maxRecords, scanLimit) {
  const rows = [];
  let truncated = false;
  let headerFound = false;
  let dataRowsSeen = 0;
  let records = 0;

  for (const row of allRows) {
    if (!headerFound) {
      if (!isBlankRow(row)) {
        headerFound = true;
        rows.push(row);
      }
      continue; // blank rows before the header are skipped
    }
    dataRowsSeen += 1;
    if (dataRowsSeen > scanLimit) {
      truncated = true;
      break;
    }
    if (!isBlankRow(row)) {
      records += 1;
      if (records > maxRecords) {
        truncated = true;
        break;
      }
    }
    rows.push(row);
  }
  return { rows, truncated };
}

export class XlsxParser extends Parser {
  get fileType() {
    return "xlsx";
  }

  verifyContent(buffer) {
    if (startsWith(buffer, OLE_SIGNATURE)) {
      throw xlsxError(
        "It is an older Excel (.xls) file or a password-protected workbook. Save it as a normal .xlsx file without a password.",
      );
    }
    if (!startsWith(buffer, ZIP_SIGNATURE)) {
      throw xlsxError("The content is not an Excel (.xlsx) workbook.");
    }
    // Day 13: stop a ZIP bomb before SheetJS inflates anything (reads the ZIP directory only).
    const size = checkZipSize(buffer);
    if (!size.ok) throw xlsxError(size.reason);
  }

  parse(buffer, { sheet, maxRecords, scanLimit }) {
    // Pass 1: read only the worksheet names (cheap, no cell data).
    const sheetNames =
      readWorkbook(buffer, { bookSheets: true }).SheetNames ?? [];
    if (sheetNames.length === 0) {
      throw xlsxError("The workbook contains no worksheets.");
    }
    const index = chooseSheetIndex(sheetNames, sheet);
    const sheetName = sheetNames[index];

    // Pass 2: read ONLY the chosen worksheet, and only the header plus `scanLimit` data rows.
    const rowBudget = scanLimit + 1;
    const workbook = readWorkbook(buffer, {
      sheets: index,
      sheetRows: rowBudget,
      cellNF: true,
    });
    const ws = workbook.Sheets?.[sheetName];

    if (!ws) {
      return { sheetName, sheetNames, rows: [], truncated: false }; // e.g. a chart sheet
    }

    const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
    const { rows, truncated } = applyLimits(
      worksheetToRows(ws, date1904),
      maxRecords,
      scanLimit,
    );

    // SheetJS records the full range in !fullref when it stopped reading at sheetRows,
    // meaning the worksheet extends beyond what we read. Never drop that silently.
    return {
      sheetName,
      sheetNames,
      rows,
      truncated: truncated || Boolean(ws["!fullref"]),
    };
  }
}
