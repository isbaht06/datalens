import Papa from 'papaparse';
import { Parser } from './Parser.js';
import { isBlankRow } from './rowUtils.js';
import { uploadError } from '../../utils/uploadErrors.js';

// CONCRETE PRODUCT in the Factory Method pattern: reads CSV files with PapaParse.
// It follows the Parser contract (see Parser.js): it stops early at the record or
// scan limit and reports truncated: true, so huge files are never parsed completely.

// Start-of-file signatures of common NON-text files, used to give a helpful message
// when someone uploads (or renames) a different kind of file as .csv.
const BINARY_SIGNATURES = [
  { bytes: [0x50, 0x4b, 0x03, 0x04], detail: 'It looks like a ZIP or Excel (.xlsx) file, not text. Save the data as a real CSV file.' },
  { bytes: [0x25, 0x50, 0x44, 0x46], detail: 'It looks like a PDF document, not a CSV file.' },
  { bytes: [0xd0, 0xcf, 0x11, 0xe0], detail: 'It looks like an older Office (.xls) file, not a CSV file.' },
];

const startsWith = (buffer, bytes) => bytes.every((byte, index) => buffer[index] === byte);
const isUtf16 = (buffer) =>
  (buffer[0] === 0xff && buffer[1] === 0xfe) || (buffer[0] === 0xfe && buffer[1] === 0xff);
const csvError = (detail) => uploadError('INVALID_CONTENT', { fileType: 'csv', detail });

// How much of the file is looked at to detect the delimiter, and how many rows of it.
const DETECTION_SAMPLE_CHARS = 64 * 1024;
const DETECTION_SAMPLE_ROWS = 10;

// Decodes bytes to text. UTF-8 is tried first (a UTF-8 BOM is removed automatically);
// if the bytes are not valid UTF-8 we fall back to Windows-1252, which is what older
// Excel versions use for "CSV" files with accented characters.
function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

// Finds the delimiter (comma, semicolon, tab or pipe) from the start of the file.
// Blank lines are skipped on purpose: PapaParse's guess is confused by them, for example the
// empty line after the last line break makes a 2-column semicolon file look like 1 column.
function detectDelimiter(text) {
  const sample = text.slice(0, DETECTION_SAMPLE_CHARS);
  const result = Papa.parse(sample, {
    delimiter: '', // auto-detect
    skipEmptyLines: 'greedy',
    preview: DETECTION_SAMPLE_ROWS,
  });
  return result.meta.delimiter || ',';
}

export class CsvParser extends Parser {
  get fileType() {
    return 'csv';
  }

  verifyContent(buffer) {
    if (isUtf16(buffer)) {
      throw csvError('The file uses UTF-16 text encoding, which is not supported. Save it as "CSV UTF-8" and upload it again.');
    }
    for (const signature of BINARY_SIGNATURES) {
      if (startsWith(buffer, signature.bytes)) throw csvError(signature.detail);
    }
    if (buffer.includes(0)) {
      throw csvError('It contains binary data, so it does not look like a text file.');
    }
  }

  parse(buffer, { maxRecords, scanLimit }) {
    const text = decodeText(buffer);
    if (!/\S/.test(text)) {
      throw uploadError('EMPTY_FILE'); // only spaces and line breaks
    }

    const rows = [];
    let truncated = false;
    let headerFound = false;
    let leadingBlankRows = 0; // blank lines before the header are skipped
    let dataRowsSeen = 0; // raw data rows after the header, blank ones included
    let records = 0; // non-blank data rows
    let unclosedQuote = false;

    Papa.parse(text, {
      delimiter: detectDelimiter(text),
      skipEmptyLines: false, // we count blank rows ourselves (the scan limit)
      step(results, parser) {
        if (results.errors.some((error) => error.code === 'MissingQuotes')) {
          unclosedQuote = true;
        }
        const row = results.data;

        if (!headerFound) {
          if (!isBlankRow(row)) {
            headerFound = true;
            rows.push(row);
          } else if (++leadingBlankRows > scanLimit) {
            truncated = true;
            parser.abort();
          }
          return;
        }

        dataRowsSeen += 1;
        if (dataRowsSeen > scanLimit) {
          truncated = true;
          parser.abort();
          return;
        }
        if (!isBlankRow(row)) {
          records += 1;
          if (records > maxRecords) {
            truncated = true;
            parser.abort();
            return;
          }
        }
        rows.push(row);
      },
    });

    if (unclosedQuote) {
      throw csvError('A quoted value is never closed (a quote character is missing), so the rest of the file could not be read.');
    }
    return { sheetName: null, sheetNames: [], rows, truncated };
  }
}