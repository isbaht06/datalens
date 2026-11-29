import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  describeRange,
  hasNext,
  hasPrevious,
} from "../src/features/datasets/pagination.js";

describe("describeRange", () => {
  test("first page", () => {
    assert.equal(
      describeRange({ page: 1, limit: 10, totalItems: 25 }),
      "Showing 1 to 10 of 25 rows",
    );
  });

  test("middle page", () => {
    assert.equal(
      describeRange({ page: 2, limit: 10, totalItems: 25 }),
      "Showing 11 to 20 of 25 rows",
    );
  });

  test("a partial last page ends at the total", () => {
    assert.equal(
      describeRange({ page: 3, limit: 10, totalItems: 25 }),
      "Showing 21 to 25 of 25 rows",
    );
  });

  test("no items", () => {
    assert.equal(
      describeRange({ page: 1, limit: 10, totalItems: 0 }),
      "No rows",
    );
  });

  test("a page past the end says so and keeps the total", () => {
    assert.equal(
      describeRange({ page: 9, limit: 10, totalItems: 25 }),
      "No rows on this page (25 in total)",
    );
  });

  test("the noun is configurable and big numbers get thousands separators", () => {
    assert.equal(
      describeRange({ page: 1, limit: 10, totalItems: 2, noun: "datasets" }),
      "Showing 1 to 2 of 2 datasets",
    );
    assert.equal(
      describeRange({ page: 1, limit: 50, totalItems: 12345 }),
      "Showing 1 to 50 of 12,345 rows",
    );
  });
});

describe("page buttons and sizes", () => {
  test("hasPrevious and hasNext follow the page and the page count", () => {
    assert.equal(hasPrevious(1), false);
    assert.equal(hasPrevious(2), true);
    assert.equal(hasNext(1, 3), true);
    assert.equal(hasNext(3, 3), false);
    assert.equal(hasNext(1, 0), false);
  });

  test("page sizes are ascending, include the default and never exceed the server maximum of 200", () => {
    assert.ok(PAGE_SIZES.includes(DEFAULT_PAGE_SIZE));
    assert.deepEqual(
      [...PAGE_SIZES],
      [...PAGE_SIZES].sort((a, b) => a - b),
    );
    assert.ok(PAGE_SIZES.every((size) => size >= 1 && size <= 200));
  });
});
