import { describe, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import * as XLSX from "xlsx";
import { createApp } from "../src/app.js";
import { config } from "../src/config/env.js";
import { AppError } from "../src/utils/AppError.js";
import { createFakeDatasetService } from "./helpers/fakeDatasetService.js";

// Checks what the upload controller hands to the dataset service (a fake, so no database).

const URL = "/api/datasets/upload";
const CSV = "Region,Sales\nNorth,100\nSouth,250\n";

function upload(app, buffer, filename, sheet) {
  let req = request(app).post(URL);
  if (sheet !== undefined) req = req.field("sheet", sheet);
  return req.attach("file", buffer, filename);
}

describe("upload persistence (controller + dataset service)", () => {
  test("a valid CSV is handed to the service unchanged and the response carries the dataset id", async () => {
    const service = createFakeDatasetService();
    const app = createApp({ datasetService: service });
    const original = Buffer.from(CSV);

    const res = await upload(app, original, "sales.csv");

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.match(res.body.data.datasetId, /^[a-f0-9]{24}$/);
    assert.equal(res.body.data.status, "uploaded");
    assert.equal(res.body.data.rowCount, 2); // the Day 3 summary fields are still there

    assert.equal(service.saved.length, 1);
    const [call] = service.saved;
    assert.equal(call.datasetId, res.body.data.datasetId);
    assert.ok(
      call.buffer.equals(original),
      "the original bytes must reach the service unchanged",
    );
    assert.equal(call.originalName, "sales.csv");
    assert.equal(call.sizeBytes, original.length);
    assert.deepEqual(call.limits, {
      maxRows: config.maxRows,
      maxColumns: config.maxColumns,
    });
    assert.equal(call.parsed.fileType, "csv");
    assert.equal(call.parsed.rowCount, 2);
  });

  test("an XLSX upload passes the chosen worksheet to the service", async () => {
    const service = createFakeDatasetService();
    const app = createApp({ datasetService: service });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["a"], [1]]),
      "Jan",
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["b"], [2]]),
      "Feb",
    );
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    const res = await upload(app, buffer, "months.xlsx", "Feb");

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.sheetName, "Feb");
    assert.equal(service.saved[0].parsed.fileType, "xlsx");
    assert.equal(service.saved[0].parsed.sheetName, "Feb");
  });

  test("rejected uploads never reach the service, so nothing is saved (D30)", async () => {
    const service = createFakeDatasetService();
    const app = createApp({ datasetService: service });
    const bad = [
      [Buffer.from("hello"), "notes.txt"],
      [Buffer.alloc(0), "empty.csv"],
      [Buffer.from("A,B\n"), "header-only.csv"],
      [Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]), "fake.csv"],
      [Buffer.from("garbage"), "broken.xlsx"],
    ];
    for (const [buffer, filename] of bad) {
      const res = await upload(app, buffer, filename);
      assert.ok(
        res.status >= 400 && res.status < 500,
        `${filename}: ${res.status}`,
      );
      assert.equal(res.body.success, false, filename);
    }
    assert.equal(service.saved.length, 0);
  });

  test("a DATABASE_UNAVAILABLE error from the service becomes a 503 error envelope", async () => {
    const unavailable = {
      async createDataset() {
        throw new AppError(
          503,
          "DATABASE_UNAVAILABLE",
          "The database is not available right now.",
        );
      },
    };
    const app = createApp({ datasetService: unavailable });

    const res = await upload(app, Buffer.from(CSV), "sales.csv");

    assert.equal(res.status, 503);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, "DATABASE_UNAVAILABLE");
    assert.equal(typeof res.body.error.message, "string");
    assert.equal(res.body.error.stack, undefined);
  });
});
