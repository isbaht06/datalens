import { describe, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { Dataset } from "../src/models/Dataset.js";
import { isMissingValue } from "../src/utils/missingValues.js";
import {
  inferColumnType,
  inferColumnTypes,
  isNumericMeasure,
} from "../src/services/profiling/inferColumnTypes.js";

// Each value is tested on its own, as a one-value column.
function assertEachAlone(values, expected, name = "col") {
  for (const value of values) {
    assert.equal(
      inferColumnType([value], name),
      expected,
      `${String(value)} -> ${expected}`,
    );
  }
}

describe("isMissingValue", () => {
  test("null, undefined, empty and whitespace-only text and NaN are missing", () => {
    for (const cell of [null, undefined, "", "   ", "\t\n", NaN]) {
      assert.equal(isMissingValue(cell), true, String(cell));
    }
  });

  test("NA, N/A, NULL and NaN are missing in any case, with spaces around them", () => {
    for (const cell of [
      "NA",
      "na",
      "Na",
      " N/A ",
      "n/a",
      "NULL",
      "null",
      "NaN",
      "nan",
      " nan ",
    ]) {
      assert.equal(isMissingValue(cell), true, cell);
    }
  });

  test("0, false, None, -, ? and ordinary text are not missing", () => {
    for (const cell of [
      0,
      false,
      "0",
      "None",
      "none",
      "-",
      "?",
      "abc",
      "N.A.",
      "North America",
    ]) {
      assert.equal(isMissingValue(cell), false, String(cell));
    }
  });
});

describe("inferColumnType: missing values", () => {
  test("a column with no values has an unknown type (null)", () => {
    assert.equal(inferColumnType([]), null);
  });

  test("a column where every cell is missing or a placeholder is unknown (null)", () => {
    assert.equal(
      inferColumnType([null, "", "NA", "  ", "n/a", undefined]),
      null,
    );
  });

  test("missing cells are ignored when deciding the type", () => {
    assert.equal(inferColumnType(["1", "NA", "3", ""]), "numeric");
    assert.equal(inferColumnType([true, "", null]), "boolean");
    assert.equal(inferColumnType(["2024-01-05", null, "N/A"]), "date");
    assert.equal(inferColumnType(["North", "", "NULL"]), "categorical");
  });
});

describe("inferColumnType: boolean", () => {
  test("native booleans and true/false text in any case are boolean", () => {
    assert.equal(inferColumnType([true, false, true]), "boolean");
    assert.equal(inferColumnType(["TRUE", "false", " True "]), "boolean");
    assert.equal(inferColumnType([true, "FALSE"]), "boolean");
  });

  test("yes/no and Y/N are categorical, not boolean", () => {
    assert.equal(inferColumnType(["yes", "no", "yes"]), "categorical");
    assert.equal(inferColumnType(["Y", "N"]), "categorical");
  });

  test("0/1 columns are numeric, not boolean", () => {
    assert.equal(inferColumnType([0, 1, 1, 0]), "numeric");
    assert.equal(inferColumnType(["1", "0", "1"]), "numeric");
  });

  test("one non-boolean value makes the column categorical", () => {
    assert.equal(inferColumnType(["true", "maybe"]), "categorical");
    assert.equal(inferColumnType([true, 1]), "categorical");
  });
});

describe("inferColumnType: date", () => {
  test("valid YYYY-MM-DD and YYYY/MM/DD dates are dates, spaces around them ignored", () => {
    assert.equal(inferColumnType(["2024-01-05", "2024-12-31"]), "date");
    assert.equal(inferColumnType(["2024/01/05", "2024/12/31"]), "date");
    assert.equal(inferColumnType([" 2024-01-05 "]), "date");
    assert.equal(inferColumnType(["2024-01-05", "2024/01/06"]), "date"); // each value is valid
  });

  test("mixed separators inside one value are not dates", () => {
    assertEachAlone(["2024/01-05", "2024-01/05"], "categorical");
  });

  test("timestamps with T or a space, seconds, fractions, Z and offsets are dates", () => {
    assertEachAlone(
      [
        "2024-01-05T10:30:00Z",
        "2024-01-05 10:30",
        "2024-01-05T10:30:15.123+05:30",
        "2024/01/05 23:59:59",
        "2024-01-05T10:30:00-0800",
        "2024-01-05T10:30:00.5Z",
      ],
      "date",
    );
  });

  test("ambiguous DD/MM/YYYY and MM/DD/YYYY stay categorical", () => {
    assertEachAlone(
      ["03/04/2024", "13/01/2024", "01/13/2024", "3/4/2024", "25-12-2024"],
      "categorical",
    );
  });

  test("impossible calendar dates are rejected and leap years are respected", () => {
    assertEachAlone(
      [
        "2024-02-30",
        "2023-02-29",
        "1900-02-29",
        "2024-04-31",
        "2024-13-01",
        "2024-00-10",
        "2024-01-00",
        "0000-01-01",
      ],
      "categorical",
    );
    assertEachAlone(["2024-02-29", "2000-02-29"], "date");
  });

  test("invalid times and offsets are rejected", () => {
    assertEachAlone(
      [
        "2024-01-05T24:00:00",
        "2024-01-05T10:60",
        "2024-01-05T10:30:60",
        "2024-01-05T10:30:00+15:00",
        "2024-01-05T10:30:00+05:60",
        "2024-01-05T10",
        "2024-01-05T",
      ],
      "categorical",
    );
  });

  test("loose formats are not dates", () => {
    assertEachAlone(
      ["2024-1-5", "Jan 5 2024", "2024-01", "2024.01.05", "05-01-2024"],
      "categorical",
    );
    // A compact date such as 20240105 is just a whole number, so it is numeric (not a date).
    assert.equal(inferColumnType(["20240105", "20240106"], "Sales"), "numeric");
  });

  test("numbers (such as Excel serials) are not dates, and one non-date makes the column categorical", () => {
    assert.equal(inferColumnType([45356, 45357]), "numeric");
    assert.equal(inferColumnType(["2024-01-05", "soon"]), "categorical");
    assert.equal(inferColumnType(["2024-01-05", 45356]), "categorical");
  });
});

describe("inferColumnType: numeric", () => {
  test("native numbers and plain numeric text are numeric", () => {
    assert.equal(inferColumnType([1, 2.5, -3, 0]), "numeric");
    assertEachAlone(
      ["12", "-3.5", ".5", "1e3", "+7", "5.", " 42 ", "0", "-0.25", "2E-3"],
      "numeric",
    );
    assert.equal(inferColumnType(["1", 2, "3.5"]), "numeric");
  });

  test("thousands separators, percentages and currency stay categorical", () => {
    assertEachAlone(
      ["1,234", "12%", "$5", "1 234", "1.234,5", "0x10", "1_000", "five"],
      "categorical",
    );
  });

  test("non-finite values stay categorical", () => {
    assertEachAlone(
      ["Infinity", "-Infinity", "1e999", "-1e999", Infinity, -Infinity],
      "categorical",
    );
  });

  test("the 100% rule: one non-numeric value makes the column categorical", () => {
    assert.equal(inferColumnType(["1", "2", "abc"]), "categorical");
    assert.equal(inferColumnType(["10", "20", "3 apples"]), "categorical");
    assert.equal(inferColumnType([1, 2, "x"]), "categorical");
  });
});

describe("inferColumnType: identifier", () => {
  test("id-like column names make a numeric column an identifier", () => {
    const names = [
      "id",
      "ID",
      "Id",
      "Order ID",
      "customer_id",
      "CustomerID",
      "OrderId",
      "order-id",
      "Code",
      "Country Code",
      "zip",
      "Zip Code",
      "ZipCode",
      "zipcode",
      "Postal Code",
      "postal",
      "phone",
      "Phone Number",
      "Mobile",
      "mobile_no",
      "CNIC",
      "cnic_number",
    ];
    for (const name of names) {
      assert.equal(inferColumnType(["1", "2", "3"], name), "identifier", name);
    }
  });

  test("names that merely contain the letters 'id' do not make an identifier", () => {
    const names = [
      "Paid",
      "Valid",
      "Android",
      "Grid",
      "Void",
      "Bid",
      "Identity",
      "Candidate",
      "Idle",
      "Amount",
      "Sales",
    ];
    for (const name of names) {
      assert.equal(inferColumnType(["1", "2", "3"], name), "numeric", name);
    }
  });

  test("leading zeros make an otherwise numeric column an identifier (heuristic)", () => {
    assert.equal(
      inferColumnType(["00123", "00456", "789"], "Sales"),
      "identifier",
    );
    assert.equal(inferColumnType(["007", "8"], "Sales"), "identifier");
    assert.equal(inferColumnType(["00"], "Sales"), "identifier");
  });

  test("zero and decimals such as 0.5 are not leading-zero identifiers", () => {
    assert.equal(
      inferColumnType(["0", "0.5", "10", "0.25", "100"], "Sales"),
      "numeric",
    );
    assert.equal(inferColumnType(["-0.5", "0"], "Sales"), "numeric");
  });

  test("integers longer than 15 digits are identifiers, 15 digits are not (text and native)", () => {
    assert.equal(inferColumnType(["1234567890123456"], "Sales"), "identifier");
    assert.equal(inferColumnType(["-1234567890123456"], "Sales"), "identifier");
    assert.equal(inferColumnType(["123456789012345"], "Sales"), "numeric");
    assert.equal(inferColumnType(["1234567890123456.5"], "Sales"), "numeric");
    assert.equal(inferColumnType([1000000000000000], "Sales"), "identifier");
    assert.equal(inferColumnType([999999999999999], "Sales"), "numeric");
  });

  test("an id-like name does not change a column that is not numeric", () => {
    assert.equal(inferColumnType(["A1", "B2"], "Order ID"), "categorical");
    assert.equal(inferColumnType(["2024-01-05"], "Order ID"), "date");
    assert.equal(inferColumnType([true, false], "Order ID"), "boolean");
  });

  test("isNumericMeasure accepts only the numeric type", () => {
    assert.equal(isNumericMeasure({ type: "numeric" }), true);
    for (const type of ["identifier", "date", "boolean", "categorical", null]) {
      assert.equal(isNumericMeasure({ type }), false, String(type));
    }
    assert.equal(isNumericMeasure(undefined), false);
    assert.equal(isNumericMeasure({}), false);
  });
});

describe("inferColumnTypes", () => {
  const columns = [
    {
      index: 0,
      name: "qty",
      originalName: "qty",
      renamed: false,
      reason: null,
    },
    {
      index: 1,
      name: "Column 2",
      originalName: "",
      renamed: true,
      reason: "blank",
    },
  ];

  test("adds a type to each column by its index, keeps the other fields and does not change the input", () => {
    const rows = [
      ["1", "a"],
      ["2", "b"],
      ["3", "c"],
    ];
    const result = inferColumnTypes(columns, rows);

    assert.deepEqual(
      result.map((column) => column.type),
      ["numeric", "categorical"],
    );
    assert.equal(result[1].name, "Column 2");
    assert.equal(result[1].originalName, "");
    assert.equal(result[1].renamed, true);
    assert.equal(result[1].reason, "blank");
    assert.equal(
      "type" in columns[0],
      false,
      "the input columns must stay untouched",
    );
    assert.notEqual(result[0], columns[0]);
    assert.deepEqual(rows[0], ["1", "a"], "the input rows must stay untouched");
  });

  test("every row counts: one bad value in the last row changes the type", () => {
    const rows = [
      ["1", "a"],
      ["2", "b"],
      ["oops", "c"],
    ];
    assert.equal(inferColumnTypes(columns, rows)[0].type, "categorical");
  });

  test("without rows every type is null (unknown), as for datasets saved before Step 9", () => {
    assert.deepEqual(
      inferColumnTypes(columns).map((column) => column.type),
      [null, null],
    );
    assert.deepEqual(
      inferColumnTypes(columns, []).map((column) => column.type),
      [null, null],
    );
  });
});

describe("Dataset model accepts the inferred types", () => {
  const buildDataset = (types) => {
    const id = new mongoose.Types.ObjectId();
    return new Dataset({
      _id: id,
      originalName: "types.csv",
      storedFileName: `${id}.csv`,
      fileType: "csv",
      sizeBytes: 10,
      rowCount: 1,
      columnCount: types.length,
      columns: types.map((type, index) => ({
        index,
        name: `C${index}`,
        originalName: `C${index}`,
        type,
      })),
      limits: { maxRows: 100000, maxColumns: 200 },
    });
  };

  test("numeric, identifier, date, boolean, categorical and null all pass validation", async () => {
    const doc = buildDataset([
      "numeric",
      "identifier",
      "date",
      "boolean",
      "categorical",
      null,
    ]);
    await assert.doesNotReject(doc.validate());
  });

  test("an unknown type is rejected", async () => {
    const doc = buildDataset(["string"]);
    await assert.rejects(
      doc.validate(),
      (error) =>
        error.name === "ValidationError" &&
        Object.keys(error.errors).some((path) => path.includes("type")),
    );
  });
});
