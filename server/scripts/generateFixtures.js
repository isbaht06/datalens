// Generates the SYNTHETIC sample files in /sample-data (run with: npm run fixtures).
// The data sets A to G follow the Day 3 roadmap list; expected results are in TEST_NOTES.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";

const OUTPUT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../sample-data",
);
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// ---------- helpers ----------
const csvField = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const toCsv = (rows) =>
  rows.map((row) => row.map(csvField).join(",")).join("\n") + "\n";
const write = (name, content) =>
  fs.writeFileSync(path.join(OUTPUT_DIR, name), content);
const toXlsx = (sheets) => {
  const workbook = XLSX.utils.book_new();
  for (const [name, sheet] of sheets)
    XLSX.utils.book_append_sheet(workbook, sheet, name);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
};
// Excel stores a date as the number of days since 1899-12-30 (1970-01-01 is 25569).
const excelSerial = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000 + 25569;
};

// ---------- A and B: valid small sales data (numeric, category and date columns) ----------
const SALES = [
  ["Date", "Region", "Product", "Units", "Revenue"],
  ["2024-01-05", "North", "Laptop", 3, 2400],
  ["2024-01-12", "South", "Phone", 5, 2500],
  ["2024-01-19", "East", "Tablet", 4, 1600],
  ["2024-02-02", "North", "Phone", 6, 3000],
  ["2024-02-09", "West", "Laptop", 2, 1600],
  ["2024-02-16", "South", "Tablet", 7, 2800],
  ["2024-03-01", "East", "Laptop", 5, 4000],
  ["2024-03-08", "North", "Tablet", 3, 1200],
  ["2024-03-15", "West", "Phone", 4, 2000],
  ["2024-03-22", "South", "Laptop", 6, 4800],
  ["2024-04-05", "East", "Phone", 8, 4000],
  ["2024-04-12", "North", "Laptop", 4, 3200],
];
write("sales_small.csv", toCsv(SALES));

// The Excel twin: the same data, with real numbers and real date cells (formatted yyyy-mm-dd).
const salesSheet = XLSX.utils.aoa_to_sheet(SALES);
SALES.slice(1).forEach((row, index) => {
  salesSheet[XLSX.utils.encode_cell({ r: index + 1, c: 0 })] = {
    t: "n",
    v: excelSerial(row[0]),
    z: "yyyy-mm-dd",
  };
});
write("sales_small.xlsx", toXlsx([["Sales", salesSheet]]));

// Multi-worksheet workbook (first sheet Jan has 3 rows, second sheet Feb has 2).
write(
  "months.xlsx",
  toXlsx([
    [
      "Jan",
      XLSX.utils.aoa_to_sheet([
        ["Day", "Visits"],
        [1, 120],
        [2, 135],
        [3, 128],
      ]),
    ],
    [
      "Feb",
      XLSX.utils.aoa_to_sheet([
        ["Day", "Visits"],
        [1, 140],
        [2, 150],
      ]),
    ],
  ]),
);

// ---------- C: missing cells and exact duplicate rows ----------
write(
  "quality_issues.csv",
  toCsv([
    ["Customer", "City", "Age", "Spend"],
    ["Ayesha", "Lahore", 28, 120],
    ["Bilal", "Karachi", "", 95],
    ["Chen", "", 35, 210],
    ["Dina", "Lahore", 41, ""],
    ["Ayesha", "Lahore", 28, 120], // exact duplicate of row 1
    ["Farid", "Quetta", 52, 80],
    ["Gul", "Karachi", "", 150],
    ["Bilal", "Karachi", "", 95], // exact duplicate of row 2
    ["Hira", "Lahore", 33, 175],
    ["Imran", "Multan", 29, 60],
  ]),
);

// ---------- D: one known IQR outlier (140) ----------
write(
  "outlier_scores.csv",
  toCsv([
    ["Employee", "Score"],
    ["E01", 50],
    ["E02", 52],
    ["E03", 53],
    ["E04", 54],
    ["E05", 55],
    ["E06", 55],
    ["E07", 56],
    ["E08", 57],
    ["E09", 58],
    ["E10", 60],
    ["E11", 140],
  ]),
);

// ---------- E: text only, no dates, no numeric columns (one quoted value containing a comma) ----------
write(
  "text_only.csv",
  toCsv([
    ["Name", "Department", "City"],
    ["Ayesha Khan", "Engineering", "Islamabad, Pakistan"],
    ["Bilal Ahmed", "Design", "Lahore"],
    ["Chen Wei", "Engineering", "Karachi"],
    ["Dina Raza", "Marketing", "Lahore"],
    ["Farid Ali", "Design", "Quetta"],
    ["Gul Noor", "Engineering", "Islamabad, Pakistan"],
    ["Hira Malik", "Marketing", "Multan"],
    ["Imran Shah", "Design", "Lahore"],
  ]),
);

// ---------- G: constant numeric column and a very small dataset ----------
write(
  "constant_small.csv",
  toCsv([
    ["Item", "Score"],
    ["Pen", 5],
    ["Book", 5],
    ["Lamp", 5],
  ]),
);

// ---------- header handling (blank and duplicate headers; year-like numeric headers) ----------
write(
  "messy_headers.csv",
  toCsv([
    ["id", "", "id", "Region"],
    [1, "a", "b", "North"],
    [2, "c", "d", "South"],
  ]),
);
write(
  "year_headers.csv",
  toCsv([
    [2023, 2024, 2025],
    [10, 20, 30],
  ]),
);

// ---------- F: files that must be rejected ----------
write("empty.csv", "");
write("header_only.csv", toCsv([["Region", "Sales"]]));
write("notes.txt", "Synthetic sample file: an unsupported file type.\n");
write(
  "legacy.xls",
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
); // old Office signature
write(
  "zip_as_csv.csv",
  Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00]),
); // ZIP renamed to .csv
write(
  "fake_text.xlsx",
  toCsv([
    ["A", "B"],
    [1, 2],
  ]),
); // plain text renamed to .xlsx
write(
  "corrupt.xlsx",
  Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from("Not a real workbook (synthetic corrupt fixture)."),
  ]),
);

// ---------- H: Day 7 patterns and trends (dated, two channels, three numeric columns) ----------
// March 2024 is deliberately missing: it must appear as a gap, never as zero.
const TRENDS_DEMO = [
  ["Date", "Channel", "Visits", "Signups", "Bounce"],
  ["2024-01-15", "Web", 100, 5, 40],
  ["2024-01-28", "Mobile", 120, 6, 38],
  ["2024-02-10", "Web", 130, 7, 41],
  ["2024-02-20", "Mobile", 150, 8, 36],
  ["2024-04-05", "Web", 170, 9, 39],
  ["2024-04-18", "Mobile", 190, 10, 37],
  ["2024-05-09", "Web", 210, 11, 42],
  ["2024-05-30", "Mobile", 230, 12, 35],
  ["2024-06-11", "Web", 250, 13, 40],
  ["2024-06-25", "Mobile", 270, 14, 38],
];
write("trends_demo.csv", toCsv(TRENDS_DEMO));

console.log(`Sample files written to ${OUTPUT_DIR}`);
