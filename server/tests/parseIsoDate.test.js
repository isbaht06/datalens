import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseIsoDate } from "../src/services/profiling/inferColumnTypes.js";

describe("parseIsoDate", () => {
  test("date only is midnight UTC", () => {
    assert.equal(parseIsoDate("1970-01-02"), 86400000);
    assert.equal(parseIsoDate("2024/01/05"), Date.UTC(2024, 0, 5));
  });

  test("time zone offsets move the instant; no offset is read as UTC", () => {
    assert.equal(parseIsoDate("2024-01-01T10:00:00+05:00"), Date.UTC(2024, 0, 1, 5, 0, 0));
    assert.equal(parseIsoDate("2024-01-01T10:00:00-02:30"), Date.UTC(2024, 0, 1, 12, 30, 0));
    assert.equal(parseIsoDate("2024-01-01 10:00"), Date.UTC(2024, 0, 1, 10, 0, 0));
    assert.equal(parseIsoDate("2024-01-01T10:00:00Z"), Date.UTC(2024, 0, 1, 10, 0, 0));
  });

  test("invalid or non-text values give null", () => {
    for (const bad of ["2023-02-29", "2024-13-01", "05/01/2024", "2024-01-01T25:00", "hello", 45000, null, undefined]) {
      assert.equal(parseIsoDate(bad), null, String(bad));
    }
    assert.equal(parseIsoDate("2024-02-29") !== null, true); // leap day
  });
});
