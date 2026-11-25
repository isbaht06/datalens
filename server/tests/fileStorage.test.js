import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { config } from "../src/config/env.js";
import {
  buildStoredFileName,
  deleteOriginalFile,
  readOriginalFile,
  resolveStoredPath,
  saveOriginalFile,
} from "../src/services/storage/fileStorage.js";

// A random 24-character hex id, the same shape as a MongoDB ObjectId.
const newId = () => crypto.randomBytes(12).toString("hex");

let baseDir; // temporary storage folder for these tests

before(async () => {
  baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "datalens-storage-test-"));
});

after(async () => {
  await fs.rm(baseDir, { recursive: true, force: true });
});

describe("file storage configuration", () => {
  test("the configured upload folder is an absolute path", () => {
    assert.ok(path.isAbsolute(config.uploadDir), config.uploadDir);
  });
});

describe("file storage service", () => {
  test("saves the file unchanged as <id>.<type>, creating the folder if needed", async () => {
    const id = newId();
    const nestedDir = path.join(baseDir, "nested", "uploads");
    // Every possible byte value, so any text conversion or truncation would be detected.
    const original = Buffer.from(Array.from({ length: 256 }, (_, i) => i));

    const storedName = await saveOriginalFile(
      { datasetId: id, fileType: "xlsx", buffer: original },
      nestedDir,
    );

    assert.equal(storedName, `${id}.xlsx`);
    const onDisk = await fs.readFile(path.join(nestedDir, storedName));
    assert.ok(
      onDisk.equals(original),
      "stored bytes must equal the uploaded bytes",
    );
  });

  test("refuses to overwrite an existing file and keeps the original content", async () => {
    const id = newId();
    const first = Buffer.from("a,b\n1,2\n");
    await saveOriginalFile(
      { datasetId: id, fileType: "csv", buffer: first },
      baseDir,
    );

    await assert.rejects(
      saveOriginalFile(
        { datasetId: id, fileType: "csv", buffer: Buffer.from("other") },
        baseDir,
      ),
      (error) => error.code === "EEXIST",
    );
    const kept = await readOriginalFile(`${id}.csv`, baseDir);
    assert.ok(kept.equals(first));
  });

  test("rejects invalid ids, file types and empty buffers", async () => {
    const good = Buffer.from("x");
    for (const datasetId of [
      "",
      "abc",
      "../../etc/passwd",
      "G".repeat(24),
      undefined,
    ]) {
      await assert.rejects(
        saveOriginalFile({ datasetId, fileType: "csv", buffer: good }, baseDir),
        /Invalid dataset id/,
        String(datasetId),
      );
    }
    await assert.rejects(
      saveOriginalFile(
        { datasetId: newId(), fileType: "xls", buffer: good },
        baseDir,
      ),
      /Invalid file type/,
    );
    await assert.rejects(
      saveOriginalFile(
        { datasetId: newId(), fileType: "csv", buffer: Buffer.alloc(0) },
        baseDir,
      ),
      /non-empty Buffer/,
    );
    assert.equal(buildStoredFileName(newId(), "csv").endsWith(".csv"), true);
  });

  test("reads a stored file back exactly as saved", async () => {
    const id = newId();
    const original = Buffer.from("Region,Sales\nNorth,100\n");
    await saveOriginalFile(
      { datasetId: id, fileType: "csv", buffer: original },
      baseDir,
    );
    const result = await readOriginalFile(`${id}.csv`, baseDir);
    assert.ok(result.equals(original));
  });

  test("reading a missing file gives STORED_FILE_MISSING (404)", async () => {
    await assert.rejects(
      readOriginalFile(`${newId()}.csv`, baseDir),
      (error) =>
        error.code === "STORED_FILE_MISSING" && error.statusCode === 404,
    );
  });

  test("deleting removes the file and reports true", async () => {
    const id = newId();
    await saveOriginalFile(
      { datasetId: id, fileType: "csv", buffer: Buffer.from("a\n1\n") },
      baseDir,
    );
    assert.equal(await deleteOriginalFile(`${id}.csv`, baseDir), true);
    await assert.rejects(fs.access(path.join(baseDir, `${id}.csv`)));
  });

  test("deleting a file that does not exist reports false without an error", async () => {
    assert.equal(await deleteOriginalFile(`${newId()}.xlsx`, baseDir), false);
  });

  test("deleting one dataset's file leaves other datasets' files alone", async () => {
    const keepId = newId();
    const removeId = newId();
    const keep = Buffer.from("keep\n1\n");
    await saveOriginalFile(
      { datasetId: keepId, fileType: "csv", buffer: keep },
      baseDir,
    );
    await saveOriginalFile(
      { datasetId: removeId, fileType: "csv", buffer: Buffer.from("x\n1\n") },
      baseDir,
    );

    await deleteOriginalFile(`${removeId}.csv`, baseDir);
    assert.ok((await readOriginalFile(`${keepId}.csv`, baseDir)).equals(keep));
  });

  test("path traversal and malformed names are rejected by every function", async () => {
    const bad = [
      "../secret.csv",
      "..\\secret.xlsx",
      "sales.csv",
      `${newId()}.exe`,
      `${newId()}.csv/../x.csv`,
      `${newId()}.CSV`,
      "",
      undefined,
    ];
    for (const name of bad) {
      assert.throws(
        () => resolveStoredPath(name, baseDir),
        /Invalid stored file name/,
        String(name),
      );
      await assert.rejects(
        readOriginalFile(name, baseDir),
        /Invalid stored file name/,
        String(name),
      );
      await assert.rejects(
        deleteOriginalFile(name, baseDir),
        /Invalid stored file name/,
        String(name),
      );
    }
  });
});
