import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  COLUMN_TYPES,
  UNKNOWN_TYPE,
  countByType,
  getTypeInfo,
} from "../src/features/datasets/columnTypes.js";

describe("getTypeInfo", () => {
  test("every server type has a label, a description and a colour dot", () => {
    assert.deepEqual(Object.keys(COLUMN_TYPES), [
      "numeric",
      "identifier",
      "date",
      "boolean",
      "categorical",
    ]);
    for (const [type, info] of Object.entries(COLUMN_TYPES)) {
      assert.equal(getTypeInfo(type), info);
      assert.ok(info.label.length > 0, type);
      assert.ok(info.description.length > 0, type);
      assert.match(info.dot, /^bg-/, type);
    }
  });

  test("the identifier description says it is excluded from numeric statistics", () => {
    assert.match(
      getTypeInfo("identifier").description,
      /excluded from numeric statistics/i,
    );
  });

  test("null, undefined and unrecognised values are Unknown, including object prototype names", () => {
    for (const type of [
      null,
      undefined,
      "",
      "string",
      "constructor",
      "__proto__",
      "toString",
      5,
    ]) {
      assert.equal(getTypeInfo(type), UNKNOWN_TYPE, String(type));
    }
  });
});

describe("countByType", () => {
  test("counts columns per type in a fixed order", () => {
    const columns = [
      { type: "numeric" },
      { type: "categorical" },
      { type: "numeric" },
      { type: null },
      { type: "identifier" },
    ];
    assert.deepEqual(countByType(columns), [
      { type: "numeric", label: "Numeric", count: 2 },
      { type: "identifier", label: "Identifier", count: 1 },
      { type: "categorical", label: "Categorical", count: 1 },
      { type: "unknown", label: "Unknown", count: 1 },
    ]);
  });

  test("missing types count as Unknown and no columns gives an empty list", () => {
    assert.deepEqual(countByType([{}, { type: undefined }]), [
      { type: "unknown", label: "Unknown", count: 2 },
    ]);
    assert.deepEqual(countByType([]), []);
  });
});
