import zlib from "node:zlib";

// Reads the text drawn into a PDF made by jsPDF (tests only). jsPDF writes every piece of text as
// "(text) Tj" inside a Flate-compressed content stream, so inflating the streams and collecting
// those operators gives the text the reader would see. Not a general PDF parser.
export function extractPdfText(buffer) {
  const raw = buffer.toString("latin1");
  const pieces = [];
  for (const stream of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let data = Buffer.from(stream[1], "latin1");
    try {
      data = zlib.inflateSync(data);
    } catch {
      // not compressed (fonts, images): read as is
    }
    for (const op of data.toString("latin1").matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
      pieces.push(op[1].replace(/\\(.)/g, "$1"));
    }
  }
  return pieces.join("\n");
}

/** Number of pages in a PDF (counts /Type /Page objects, not /Pages). */
export function countPdfPages(buffer) {
  return [...buffer.toString("latin1").matchAll(/\/Type\s*\/Page(?![s\w])/g)].length;
}
