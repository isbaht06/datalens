import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { MAX_UNCOMPRESSED_BYTES, MAX_ZIP_ENTRIES, checkZipSize } from "../src/services/parsing/zipGuard.js";
import { XlsxParserCreator } from "../src/services/parsing/XlsxParserCreator.js";

// Day 13: the ZIP size guard for .xlsx uploads. The archives below are built by hand: a ZIP central
// directory that DECLARES sizes (the guard never decompresses, so no real data is needed).

const sample = (name) => fs.readFileSync(new URL(`../../sample-data/${name}`, import.meta.url));

/** A minimal ZIP: local header signature, then a central directory with the given entries, then the end record. */
function fakeZip(entries, { endOverrides = {} } = {}) {
  const local = Buffer.from([0x50, 0x4b, 0x03, 0x04, ...new Array(26).fill(0)]);
  const directory = Buffer.concat(
    entries.map(({ name = "f.xml", uncompressed }) => {
      const header = Buffer.alloc(46);
      header.writeUInt32LE(0x02014b50, 0);
      header.writeUInt32LE(uncompressed, 24);
      header.writeUInt16LE(Buffer.byteLength(name), 28);
      return Buffer.concat([header, Buffer.from(name)]);
    }),
  );
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(endOverrides.count ?? entries.length, 10);
  end.writeUInt32LE(endOverrides.offset ?? local.length, 16);
  return Buffer.concat([local, directory, end]);
}

describe("checkZipSize", () => {
  test("real workbooks pass", () => {
    assert.deepEqual(checkZipSize(sample("sales_small.xlsx")), { ok: true });
    assert.deepEqual(checkZipSize(sample("months.xlsx")), { ok: true });
  });

  test("declared sizes below the limit pass, above the limit are refused (sum over all entries)", () => {
    assert.equal(checkZipSize(fakeZip([{ uncompressed: 1000 }, { uncompressed: 2000 }])).ok, true);
    assert.equal(checkZipSize(fakeZip([{ uncompressed: MAX_UNCOMPRESSED_BYTES }])).ok, true, "exactly the limit is allowed");
    assert.equal(checkZipSize(fakeZip([{ uncompressed: MAX_UNCOMPRESSED_BYTES + 1 }])).ok, false);
    const half = Math.floor(MAX_UNCOMPRESSED_BYTES / 2) + 1;
    assert.equal(checkZipSize(fakeZip([{ uncompressed: half }, { uncompressed: half }])).ok, false, "many medium entries add up");
  });

  test("ZIP64 markers and too many entries are refused", () => {
    assert.equal(checkZipSize(fakeZip([{ uncompressed: 0xffffffff }])).ok, false);
    assert.equal(checkZipSize(fakeZip([{ uncompressed: 1 }], { endOverrides: { count: 0xffff } })).ok, false);
    assert.equal(checkZipSize(fakeZip([{ uncompressed: 1 }], { endOverrides: { count: MAX_ZIP_ENTRIES + 1 } })).ok, false);
  });

  test("an unreadable or damaged directory is left to SheetJS (no false rejection, no crash)", () => {
    assert.deepEqual(checkZipSize(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])), { ok: true });
    assert.deepEqual(checkZipSize(Buffer.alloc(10)), { ok: true });
    assert.deepEqual(checkZipSize(fakeZip([{ uncompressed: 5 }], { endOverrides: { offset: 100000 } })), { ok: true });
    assert.deepEqual(checkZipSize(fakeZip([{ uncompressed: 5 }], { endOverrides: { count: 9 } })), { ok: true });
  });
});

describe("the guard inside the upload flow", () => {
  test("a zip bomb renamed .xlsx is refused as INVALID_CONTENT (422) before SheetJS reads it", async () => {
    const bomb = fakeZip([{ uncompressed: MAX_UNCOMPRESSED_BYTES + 1 }]);
    assert.throws(
      () => new XlsxParserCreator().parseFile({ buffer: bomb }),
      (error) => error.statusCode === 422 && error.code === "INVALID_CONTENT",
    );
    const res = await request(createApp()).post("/api/datasets/upload").attach("file", bomb, "bomb.xlsx");
    assert.equal(res.status, 422, JSON.stringify(res.body));
    assert.equal(res.body.error.code, "INVALID_CONTENT");
    assert.match(res.body.error.message, /expand to far more data/);
  });

  test("normal workbooks still parse", () => {
    const parsed = new XlsxParserCreator().parseFile({ buffer: sample("months.xlsx") });
    assert.equal(parsed.sheetName, "Jan");
    assert.equal(parsed.rowCount, 3);
  });
});
