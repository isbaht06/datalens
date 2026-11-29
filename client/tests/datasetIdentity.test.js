import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  analysisPath,
  formatUploadDateTime,
  nameKey,
  repeatedNameKeys,
  shortDatasetId,
} from "../src/features/datasets/datasetIdentity.js";

describe("analysisPath", () => {
  test("uses the real dataset id", () => {
    assert.equal(analysisPath("65f0a1b2c3d4e5f607182930"), "/datasets/65f0a1b2c3d4e5f607182930/analysis");
  });
  test("encodes unsafe characters", () => {
    assert.equal(analysisPath("a/b"), "/datasets/a%2Fb/analysis");
  });
});

describe("shortDatasetId", () => {
  test("is the last 6 characters", () => {
    assert.equal(shortDatasetId("65f0a1b2c3d4e5f607182930"), "182930");
  });
  test("short or missing input is returned safely", () => {
    assert.equal(shortDatasetId("abc"), "abc");
    assert.equal(shortDatasetId(undefined), "");
  });
});

describe("formatUploadDateTime", () => {
  test("shows seconds, so uploads one second apart look different", () => {
    const a = formatUploadDateTime("2026-11-28T15:12:08Z");
    const b = formatUploadDateTime("2026-11-28T15:12:09Z");
    assert.notEqual(a, b);
    assert.match(a, /:\d{2}:\d{2}/); // HH:MM:SS
  });
  test("invalid or missing dates give Unknown", () => {
    assert.equal(formatUploadDateTime("nope"), "Unknown");
    assert.equal(formatUploadDateTime(null), "Unknown");
  });
});

describe("repeatedNameKeys", () => {
  const list = [
    { originalName: "sales.csv", sheetName: null },
    { originalName: "sales.csv", sheetName: null },
    { originalName: "months.xlsx", sheetName: "Jan" },
    { originalName: "months.xlsx", sheetName: "Feb" },
    { originalName: "notes.csv" },
  ];
  test("flags only names (with worksheet) that appear more than once", () => {
    const repeated = repeatedNameKeys(list);
    assert.equal(repeated.size, 1);
    assert.ok(repeated.has(nameKey(list[0])));
    assert.ok(!repeated.has(nameKey(list[2])));
  });
  test("an empty list has no repeats", () => {
    assert.equal(repeatedNameKeys([]).size, 0);
  });
});
