// Day 13 hardening: refuses an .xlsx whose ZIP container would inflate to an unreasonable size
// (a "zip bomb"). The 5 MB upload limit only bounds the COMPRESSED file; a few KB of ZIP data can
// expand to gigabytes in memory. This reads only the ZIP central directory (a few bytes per entry,
// nothing is decompressed) and adds up the sizes each entry declares.
//
// A file whose directory cannot be found or read is NOT rejected here: SheetJS then reports it as
// the usual INVALID_CONTENT error. Declared sizes can lie, but a lying archive is still stopped by
// SheetJS failing to read it; this guard covers the honest-but-huge and the bomb cases.

export const MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024; // 150 MB: far above a 5 MB workbook of 100,000 rows
export const MAX_ZIP_ENTRIES = 5000; // a real workbook has tens of entries

const END_SIGNATURE = 0x06054b50; // end of central directory
const ENTRY_SIGNATURE = 0x02014b50; // central directory file header
const END_RECORD_MIN = 22;
const ZIP64_MARKER = 0xffffffff;

/**
 * @param {Buffer} buffer  the uploaded file
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function checkZipSize(buffer) {
  // The end record sits in the last 22 bytes + an optional comment of up to 65,535 bytes.
  const searchFrom = Math.max(0, buffer.length - END_RECORD_MIN - 0xffff);
  let end = -1;
  for (let i = buffer.length - END_RECORD_MIN; i >= searchFrom; i -= 1) {
    if (buffer.readUInt32LE(i) === END_SIGNATURE) {
      end = i;
      break;
    }
  }
  if (end === -1) return { ok: true }; // not readable here: SheetJS will report it

  const entryCount = buffer.readUInt16LE(end + 10);
  const directoryOffset = buffer.readUInt32LE(end + 16);
  if (entryCount === 0xffff || directoryOffset === ZIP64_MARKER) {
    return { ok: false, reason: "The workbook uses an unusual ZIP64 layout that is not supported." };
  }
  if (entryCount > MAX_ZIP_ENTRIES) {
    return { ok: false, reason: "The workbook contains an unreasonable number of internal files." };
  }

  let position = directoryOffset;
  let total = 0;
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (position + 46 > buffer.length || buffer.readUInt32LE(position) !== ENTRY_SIGNATURE) {
      return { ok: true }; // damaged directory: SheetJS will report it
    }
    const uncompressed = buffer.readUInt32LE(position + 24);
    if (uncompressed === ZIP64_MARKER) {
      return { ok: false, reason: "The workbook contains an internal file that is too large." };
    }
    total += uncompressed;
    if (total > MAX_UNCOMPRESSED_BYTES) {
      return { ok: false, reason: "The workbook would expand to far more data than a normal spreadsheet." };
    }
    const nameLength = buffer.readUInt16LE(position + 28);
    const extraLength = buffer.readUInt16LE(position + 30);
    const commentLength = buffer.readUInt16LE(position + 32);
    position += 46 + nameLength + extraLength + commentLength;
  }
  return { ok: true };
}
