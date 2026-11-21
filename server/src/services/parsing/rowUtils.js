// Small helpers shared by the parsers and the ParserCreator.

/** True for null, undefined and text that is empty or only spaces. 0 and false are NOT blank. */
export function isBlankCell(cell) {
  return cell === null || cell === undefined || String(cell).trim() === '';
}

/** True when every cell in the row is blank (an empty line, or a row of empty cells). */
export function isBlankRow(row) {
  return row.every(isBlankCell);
}