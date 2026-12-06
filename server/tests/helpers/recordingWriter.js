// A stand-in for PdfWriter (tests only) that RECORDS what a report section asks it to write instead
// of drawing a PDF. Section decorators can then be tested on their content: which headings, which
// table rows and which numbers. `doc` ignores every drawing call and splits text into one line.
let blackHole;
blackHole = new Proxy(function blackHole() {}, {
  get: (_target, property) => (property === "splitTextToSize" ? (text) => [String(text)] : blackHole),
  apply: () => blackHole,
});

export function createRecordingWriter() {
  const calls = [];
  const record = (name) => (...args) => {
    calls.push({ name, args });
  };
  const writer = {
    calls,
    doc: blackHole,
    left: 40,
    right: 555,
    width: 515,
    bottom: 780,
    y: 40,
    sectionHeading: record("sectionHeading"),
    subheading: record("subheading"),
    paragraph: record("paragraph"),
    note: record("note"),
    statCards: record("statCards"),
    table: record("table"),
    labelledBox: record("labelledBox"),
    ensureSpace: () => {},
    newPage: () => {},
    gap: () => {},
    /** Headings written so far, in order. */
    headings: () => calls.filter((call) => call.name === "sectionHeading").map((call) => call.args[0]),
    /** All tables written so far: [{head, body}]. */
    tables: () => calls.filter((call) => call.name === "table").map((call) => call.args[0]),
    /** All plain text written so far (paragraphs, notes, sub headings, box lines) as one string. */
    text: () =>
      calls
        .flatMap((call) => (["paragraph", "note", "subheading"].includes(call.name) ? [call.args[0]] : call.name === "labelledBox" ? [call.args[0], ...call.args[1]] : []))
        .join("\n"),
  };
  return writer;
}
