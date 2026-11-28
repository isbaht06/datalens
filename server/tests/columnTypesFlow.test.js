import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import * as XLSX from "xlsx";
import { createApp } from "../src/app.js";
import { createDatasetService } from "../src/services/datasetService.js";
import { getParserCreator } from "../src/services/parsing/parserSelector.js";
import { inferColumnTypes } from "../src/services/profiling/inferColumnTypes.js";
import { createFakeDatasetModel } from "./helpers/fakeDatasetModel.js";

// Type inference with the real parsers and the real upload flow (fake model, no MongoDB).

const LIMITS = { maxRows: 100000, maxColumns: 200 };
const API = "/api/datasets";

const TYPES_CSV =
  [
    "order_id,amount,placed,paid,region,notes,received,mixed,qty",
    "001,12.5,2024-01-05,TRUE,North,,03/04/2024,1,5",
    "002,NA,2024-01-06,false,South,NA,13/04/2024,2,6",
    "003,7,2024-01-07,TRUE,NA,,25/12/2024,x,7",
  ].join("\n") + "\n";

const EXPECTED_CSV_TYPES = {
  order_id: "identifier", // leading zeros and an id-like name
  amount: "numeric", // NA is missing, so it is ignored
  placed: "date",
  paid: "boolean",
  region: "categorical", // NA is missing, North and South are text
  notes: null, // every cell is empty or NA: unknown
  received: "categorical", // DD/MM/YYYY is ambiguous
  mixed: "categorical", // 1, 2 and x: the 100% rule
  qty: "numeric",
};

const typesByName = (columns) =>
  Object.fromEntries(columns.map((column) => [column.name, column.type]));

let rootDir;
before(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-types-test-"));
});
after(async () => {
  await fs.rm(rootDir, { recursive: true, force: true });
});

// A fresh app with the REAL dataset service, a fake model and a temporary storage folder.
async function setup() {
  const baseDir = await fs.mkdtemp(path.join(rootDir, "t-"));
  const model = createFakeDatasetModel();
  const datasetService = createDatasetService({
    model,
    baseDir,
    isConnected: () => true,
  });
  return { baseDir, model, app: createApp({ datasetService }) };
}

async function uploadTypesCsv(env) {
  const res = await request(env.app)
    .post(`${API}/upload`)
    .attach("file", Buffer.from(TYPES_CSV), "types.csv");
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.datasetId;
}

describe("type inference with the real parsers", () => {
  test("CSV: every kind of column gets the expected type and the parsed values stay original text", () => {
    const parsed = getParserCreator(".csv").parseFile(
      { buffer: Buffer.from(TYPES_CSV) },
      LIMITS,
    );
    const columns = inferColumnTypes(parsed.columns, parsed.rows);

    assert.deepEqual(typesByName(columns), EXPECTED_CSV_TYPES);
    assert.equal(parsed.rows[0][0], "001", "leading zeros are kept");
    assert.equal(parsed.rows[1][1], "NA", "the placeholder is kept as written");
    assert.equal(parsed.rows[2][4], "NA");
  });

  test("XLSX: native numbers and booleans, text, and date-formatted cells (depends on the Day 3 date rule D24)", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["qty", "flag", "label", "when"],
      [1, true, "a", 45356], // 45356 is 2024-03-05 as an Excel serial number
      [2.5, false, "b", 45357],
    ]);
    sheet.D2.z = "yyyy-mm-dd"; // a date number format, so the parser reads these as dates
    sheet.D3.z = "yyyy-mm-dd";
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Data");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    const parsed = getParserCreator(".xlsx").parseFile({ buffer }, LIMITS);
    const columns = inferColumnTypes(parsed.columns, parsed.rows);

    assert.deepEqual(typesByName(columns), {
      qty: "numeric",
      flag: "boolean",
      label: "categorical",
      when: "date",
    });
    assert.equal(parsed.rows[0][0], 1, "numbers stay native");
    assert.equal(parsed.rows[0][1], true, "booleans stay native");
  });
});

describe("type inference through the upload API", () => {
  test("upload saves the types: GET /api/datasets/:id returns them and the record holds them", async () => {
    const env = await setup();
    const id = await uploadTypesCsv(env);

    const detail = await request(env.app).get(`${API}/${id}`);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.deepEqual(typesByName(detail.body.data.columns), EXPECTED_CSV_TYPES);

    assert.deepEqual(
      typesByName(env.model.store.get(id).columns),
      EXPECTED_CSV_TYPES,
    );
  });

  test("the rows endpoint and the stored file keep the original values", async () => {
    const env = await setup();
    const id = await uploadTypesCsv(env);

    const rows = await request(env.app).get(`${API}/${id}/rows`);
    assert.equal(rows.status, 200, JSON.stringify(rows.body));
    assert.equal(rows.body.data.totalRows, 3);
    assert.equal(rows.body.data.rows[0].values[0], "001");
    assert.equal(rows.body.data.rows[1].values[1], "NA");

    const stored = await fs.readFile(path.join(env.baseDir, `${id}.csv`));
    assert.ok(
      stored.equals(Buffer.from(TYPES_CSV)),
      "the stored file must be unchanged",
    );
  });

  test("a dataset saved without types (type null) still opens and its rows still load", async () => {
    const env = await setup();
    const id = await uploadTypesCsv(env);
    for (const column of env.model.store.get(id).columns) column.type = null; // simulate an older record

    const detail = await request(env.app).get(`${API}/${id}`);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.ok(detail.body.data.columns.every((column) => column.type === null));

    const rows = await request(env.app).get(`${API}/${id}/rows`);
    assert.equal(rows.status, 200, JSON.stringify(rows.body));
    assert.equal(rows.body.data.totalRows, 3);
  });
});
