import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { Report } from "../src/models/Report.js";
import { buildReportFileName, deleteReportFile, readReportFile, resolveReportPath, saveReportFile } from "../src/services/storage/reportStorage.js";

const ID = "a".repeat(24);
let dir;
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-report-storage-"));
});
after(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe("report file storage", () => {
  test("saves a PDF as <id>.pdf, reads it back unchanged, and deletes it", async () => {
    const bytes = Buffer.from("%PDF-1.3 test");
    const name = await saveReportFile(ID, bytes, dir);
    assert.equal(name, `${ID}.pdf`);
    assert.deepEqual(await readReportFile(name, dir), bytes);
    assert.equal(await deleteReportFile(name, dir), true);
    assert.equal(await deleteReportFile(name, dir), false); // already gone
  });

  test("creates the folder, never overwrites, and refuses an empty buffer", async () => {
    const nested = path.join(dir, "nested", "reports");
    await saveReportFile(ID, Buffer.from("one"), nested);
    await assert.rejects(saveReportFile(ID, Buffer.from("two"), nested), { code: "EEXIST" });
    assert.equal((await readReportFile(`${ID}.pdf`, nested)).toString(), "one");
    await assert.rejects(saveReportFile("b".repeat(24), Buffer.alloc(0), nested), /non-empty Buffer/);
  });

  test("a missing file is REPORT_FILE_MISSING (404)", async () => {
    await assert.rejects(readReportFile(`${"c".repeat(24)}.pdf`, dir), { code: "REPORT_FILE_MISSING", statusCode: 404 });
  });

  test("names are checked strictly: no path traversal, no other extension, no user text", () => {
    for (const bad of ["../x.pdf", `${ID}.csv`, `${ID}.pdf/..`, "x.pdf", `..\\${ID}.pdf`, `${ID.toUpperCase()}.pdf`, `/etc/${ID}.pdf`, "", null, 5]) {
      assert.throws(() => resolveReportPath(bad, dir), /Invalid stored report file name/);
    }
    for (const bad of ["../x", "short", `${ID}x`, 5]) assert.throws(() => buildReportFileName(bad), /Invalid report id/);
    assert.equal(path.dirname(resolveReportPath(`${ID}.pdf`, dir)), path.resolve(dir));
  });
});

describe("Report model rules (offline)", () => {
  const valid = (overrides = {}) => {
    const _id = new mongoose.Types.ObjectId();
    return {
      _id,
      datasetId: new mongoose.Types.ObjectId(),
      analysisId: new mongoose.Types.ObjectId(),
      analysisVersion: 1,
      title: "Report",
      datasetName: "sales.csv",
      sections: ["overview"],
      ...overrides,
    };
  };

  test("a minimal record is valid and starts as generating", async () => {
    const doc = new Report(valid());
    await doc.validate();
    assert.equal(doc.status, "generating");
    assert.equal(doc.storedFileName, null);
  });

  test("storedFileName must be exactly <_id>.pdf", async () => {
    const input = valid();
    await new Report({ ...input, storedFileName: `${input._id}.pdf` }).validate();
    await assert.rejects(new Report({ ...input, storedFileName: "../x.pdf" }).validate(), /storedFileName/);
    await assert.rejects(new Report({ ...input, storedFileName: `${"d".repeat(24)}.pdf` }).validate(), /storedFileName/);
  });

  test("status, title and version rules", async () => {
    await assert.rejects(new Report(valid({ status: "done" })).validate(), /status/);
    await assert.rejects(new Report(valid({ title: "x".repeat(121) })).validate(), /title/);
    await assert.rejects(new Report(valid({ analysisVersion: 0 })).validate(), /analysisVersion/);
    await assert.rejects(new Report(valid({ analysisId: undefined })).validate(), /analysisId/);
  });
});
