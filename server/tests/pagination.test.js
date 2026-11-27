import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../src/utils/AppError.js";
import {
  LIST_PAGINATION,
  MAX_PAGE,
  ROWS_PAGINATION,
  paginate,
  parsePagination,
} from "../src/utils/pagination.js";

const isPaginationError = (error) =>
  error instanceof AppError &&
  error.code === "INVALID_PAGINATION" &&
  error.statusCode === 400;

// Text values that must never be accepted as a page or limit.
const NOT_PLAIN_NUMBERS = [
  "0",
  "-1",
  "1.5",
  "abc",
  "1e3",
  "",
  " 2",
  "2 ",
  "+2",
  "0x10",
];

describe("parsePagination", () => {
  test("uses page 1 and the endpoint default limit when nothing is given", () => {
    assert.deepEqual(parsePagination({}, LIST_PAGINATION), {
      page: 1,
      limit: 10,
    });
    assert.deepEqual(parsePagination({}, ROWS_PAGINATION), {
      page: 1,
      limit: 50,
    });
  });

  test("accepts valid whole numbers", () => {
    assert.deepEqual(
      parsePagination({ page: "3", limit: "25" }, LIST_PAGINATION),
      {
        page: 3,
        limit: 25,
      },
    );
  });

  test("accepts exactly the maximum values and rejects one more", () => {
    assert.equal(parsePagination({ limit: "100" }, LIST_PAGINATION).limit, 100);
    assert.throws(
      () => parsePagination({ limit: "101" }, LIST_PAGINATION),
      isPaginationError,
    );
    assert.equal(parsePagination({ limit: "200" }, ROWS_PAGINATION).limit, 200);
    assert.throws(
      () => parsePagination({ limit: "201" }, ROWS_PAGINATION),
      isPaginationError,
    );
    assert.equal(
      parsePagination({ page: String(MAX_PAGE) }, LIST_PAGINATION).page,
      MAX_PAGE,
    );
    assert.throws(
      () => parsePagination({ page: String(MAX_PAGE + 1) }, LIST_PAGINATION),
      isPaginationError,
    );
  });

  test("rejects invalid page values, including huge numbers", () => {
    for (const page of [...NOT_PLAIN_NUMBERS, "99999999999999999999"]) {
      assert.throws(
        () => parsePagination({ page }, LIST_PAGINATION),
        isPaginationError,
        page,
      );
    }
  });

  test("rejects invalid limit values, including zero and too-large numbers", () => {
    for (const limit of [...NOT_PLAIN_NUMBERS, "99999999999999999999"]) {
      assert.throws(
        () => parsePagination({ limit }, LIST_PAGINATION),
        isPaginationError,
        limit,
      );
    }
  });

  test("rejects repeated parameters and objects", () => {
    assert.throws(
      () => parsePagination({ page: ["1", "2"] }, LIST_PAGINATION),
      isPaginationError,
    );
    assert.throws(
      () => parsePagination({ limit: ["5", "6"] }, LIST_PAGINATION),
      isPaginationError,
    );
    assert.throws(
      () => parsePagination({ page: { a: "1" } }, LIST_PAGINATION),
      isPaginationError,
    );
  });

  test("ignores query keys that are not page or limit", () => {
    const query = {
      page: "2",
      search: "north",
      sortBy: "Sales",
      filters: "{}",
    };
    assert.deepEqual(parsePagination(query, LIST_PAGINATION), {
      page: 2,
      limit: 10,
    });
  });

  test("the error message names the field that is wrong", () => {
    assert.throws(
      () => parsePagination({ page: "abc" }, LIST_PAGINATION),
      (error) => isPaginationError(error) && /page/.test(error.message),
    );
    assert.throws(
      () => parsePagination({ limit: "0" }, LIST_PAGINATION),
      (error) => isPaginationError(error) && /limit/.test(error.message),
    );
  });

  test("a missing query object falls back to the defaults", () => {
    assert.deepEqual(parsePagination(undefined, LIST_PAGINATION), {
      page: 1,
      limit: 10,
    });
    assert.deepEqual(parsePagination(null, ROWS_PAGINATION), {
      page: 1,
      limit: 50,
    });
  });
});

describe("paginate", () => {
  test("rounds the page count up and computes how many items to skip", () => {
    assert.deepEqual(paginate({ page: 1, limit: 10, totalItems: 25 }), {
      page: 1,
      limit: 10,
      totalItems: 25,
      totalPages: 3,
      skip: 0,
    });
    assert.equal(paginate({ page: 3, limit: 10, totalItems: 25 }).skip, 20);
  });

  test("an exact multiple of the limit has no extra page", () => {
    assert.equal(
      paginate({ page: 1, limit: 10, totalItems: 20 }).totalPages,
      2,
    );
  });

  test("no items means zero pages and skip 0", () => {
    const info = paginate({ page: 1, limit: 10, totalItems: 0 });
    assert.equal(info.totalPages, 0);
    assert.equal(info.skip, 0);
  });

  test("a page past the end is allowed: skip is beyond the data and totalPages stays true", () => {
    const info = paginate({ page: 9, limit: 10, totalItems: 25 });
    assert.equal(info.totalPages, 3);
    assert.equal(info.skip, 80);
  });

  test("a single item fits on one page", () => {
    assert.equal(paginate({ page: 1, limit: 50, totalItems: 1 }).totalPages, 1);
  });
});
