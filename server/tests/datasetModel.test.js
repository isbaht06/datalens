import { describe, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { Dataset } from "../src/models/Dataset.js";

// Offline schema tests: validate() checks the rules without any database connection (D31).
// Real MongoDB persistence is tested separately (decision D34).

// Builds valid input; each test overrides what it needs. _id and storedFileName stay in sync.
function validInput(overrides = {}) {
  const id = overrides._id ?? new mongoose.Types.ObjectId();
  const fileType = overrides.fileType ?? "csv";
  return {
    _id: id,
    originalName: "sales.csv",
    storedFileName: `${id}.${fileType}`,
    fileType,
    sheetName: null,
    sheetNames: [],
    sizeBytes: 1200,
    rowCount: 25,
    columnCount: 2,
    columns: [
      {
        index: 0,
        name: "Region",
        originalName: "Region",
        renamed: false,
        reason: null,
      },
      {
        index: 1,
        name: "Sales",
        originalName: "Sales",
        renamed: false,
        reason: null,
      },
    ],
    limits: { maxRows: 100000, maxColumns: 200 },
    ...overrides,
  };
}

// Names of the fields that failed validation (empty list = valid).
// validate() rejects with a ValidationError whose `errors` object is keyed by field path.
async function errorFields(doc) {
  try {
    await doc.validate();
    return [];
  } catch (error) {
    if (error.name !== "ValidationError") throw error; // a real bug, not a schema failure
    return Object.keys(error.errors);
  }
}

describe("Dataset model: basic fields", () => {
  test("a valid dataset passes validation and gets the default status", async () => {
    const doc = new Dataset(validInput());
    assert.deepEqual(await errorFields(doc), []);
    assert.equal(doc.status, "uploaded");
    assert.equal(doc.columns[0].type, null);
  });

  test("an XLSX dataset keeps its worksheet names", async () => {
    const doc = new Dataset(
      validInput({
        fileType: "xlsx",
        sheetName: "Jan",
        sheetNames: ["Jan", "Feb"],
      }),
    );
    assert.deepEqual(await errorFields(doc), []);
    assert.deepEqual([...doc.sheetNames], ["Jan", "Feb"]);
  });

  test("renamed columns keep their reason and original name", async () => {
    const doc = new Dataset(
      validInput({
        columns: [
          {
            index: 0,
            name: "Column 1",
            originalName: "",
            renamed: true,
            reason: "blank",
          },
          {
            index: 1,
            name: "Sales_2",
            originalName: "Sales",
            renamed: true,
            reason: "duplicate",
          },
        ],
      }),
    );
    assert.deepEqual(await errorFields(doc), []);
    assert.equal(doc.columns[0].originalName, "");
    assert.equal(doc.columns[1].reason, "duplicate");
  });

  test("required fields are enforced", async () => {
    const fields = await errorFields(new Dataset({}));
    for (const field of [
      "originalName",
      "storedFileName",
      "fileType",
      "sizeBytes",
      "rowCount",
      "columnCount",
      "limits",
    ]) {
      assert.ok(fields.includes(field), `${field} should be required`);
    }
  });

  test("an unsupported file type is rejected", async () => {
    const fields = await errorFields(
      new Dataset(validInput({ fileType: "xls" })),
    );
    assert.ok(fields.includes("fileType"));
  });

  test("zero rows or columns and a negative size are rejected", async () => {
    const fields = await errorFields(
      new Dataset(validInput({ rowCount: 0, columnCount: 0, sizeBytes: -1 })),
    );
    for (const field of ["rowCount", "columnCount", "sizeBytes"]) {
      assert.ok(fields.includes(field), field);
    }
  });

  test("an unknown status or column reason is rejected", async () => {
    const badStatus = await errorFields(
      new Dataset(validInput({ status: "deleted" })),
    );
    assert.ok(badStatus.includes("status"));

    const badReason = await errorFields(
      new Dataset(
        validInput({
          columnCount: 1,
          columns: [{ index: 0, name: "A", reason: "weird" }],
        }),
      ),
    );
    assert.ok(badReason.some((field) => field.startsWith("columns")));
  });
});

describe("Dataset model: storedFileName must match _id and fileType", () => {
  test("names that are not <ObjectId>.<ext> are rejected (path traversal guard)", async () => {
    for (const bad of [
      "../secret.csv",
      "sales.csv",
      "..\\x.xlsx",
      `${"a".repeat(24)}.exe`,
    ]) {
      const fields = await errorFields(
        new Dataset(validInput({ storedFileName: bad })),
      );
      assert.ok(fields.includes("storedFileName"), bad);
    }
  });

  test("a well-formed name that belongs to a different dataset id is rejected", async () => {
    const otherId = new mongoose.Types.ObjectId();
    const fields = await errorFields(
      new Dataset(validInput({ storedFileName: `${otherId}.csv` })),
    );
    assert.ok(fields.includes("storedFileName"));
  });

  test("the extension must match fileType in both directions", async () => {
    const id = new mongoose.Types.ObjectId();
    const csvNamedXlsx = new Dataset(
      validInput({ _id: id, fileType: "csv", storedFileName: `${id}.xlsx` }),
    );
    const xlsxNamedCsv = new Dataset(
      validInput({ _id: id, fileType: "xlsx", storedFileName: `${id}.csv` }),
    );
    assert.ok((await errorFields(csvNamedXlsx)).includes("storedFileName"));
    assert.ok((await errorFields(xlsxNamedCsv)).includes("storedFileName"));
  });
});

describe("Dataset model: column metadata consistency", () => {
  test("columns.length must equal columnCount (too few and too many)", async () => {
    const tooFew = new Dataset(validInput({ columnCount: 3 }));
    const tooMany = new Dataset(validInput({ columnCount: 1 }));
    assert.ok((await errorFields(tooFew)).includes("columns"));
    assert.ok((await errorFields(tooMany)).includes("columns"));
  });

  test("column indexes must be 0, 1, 2, ... in order", async () => {
    const cols = (indexes) =>
      indexes.map((index, i) => ({
        index,
        name: `C${i}`,
        originalName: `C${i}`,
      }));
    for (const indexes of [
      [0, 2],
      [1, 0],
      [0, 0],
      [1, 2],
    ]) {
      const fields = await errorFields(
        new Dataset(validInput({ columns: cols(indexes) })),
      );
      assert.ok(fields.includes("columns"), JSON.stringify(indexes));
    }
  });

  test("column working names must be unique", async () => {
    const doc = new Dataset(
      validInput({
        columns: [
          { index: 0, name: "Sales", originalName: "Sales" },
          { index: 1, name: "Sales", originalName: "Sales" },
        ],
      }),
    );
    assert.ok((await errorFields(doc)).includes("columns"));
  });
});
