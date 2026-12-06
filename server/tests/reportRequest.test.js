import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { MAX_CHARTS, MAX_TITLE_CHARS, parseReportBody } from "../src/services/reports/reportRequest.js";

const code = (body) => {
  try {
    parseReportBody(body);
  } catch (error) {
    return error.code;
  }
  return null;
};

describe("parseReportBody", () => {
  test("accepts sections and returns them in report order, with a cleaned title", () => {
    const parsed = parseReportBody({ title: "  Q1\n  review ", sections: ["outliers", "overview"] });
    assert.deepEqual(parsed, { title: "Q1 review", sections: ["overview", "outliers"], charts: [] });
  });

  test("the title is optional", () => {
    assert.equal(parseReportBody({ sections: ["overview"] }).title, null);
    assert.equal(parseReportBody({ title: "   ", sections: ["overview"] }).title, null);
    assert.equal(parseReportBody({ title: null, sections: ["overview"] }).title, null);
  });

  test("rejects a body that is not an object, missing or empty sections, unknown and repeated sections", () => {
    for (const body of [null, undefined, "x", [], 5]) assert.equal(code(body), "INVALID_REPORT_REQUEST");
    assert.equal(code({}), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: [] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: "overview" }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["overview", "nope"] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: [1] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["overview", "overview"] }), "INVALID_REPORT_REQUEST");
  });

  test("rejects a title that is not text or too long", () => {
    assert.equal(code({ title: 5, sections: ["overview"] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ title: "x".repeat(MAX_TITLE_CHARS + 1), sections: ["overview"] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ title: "x".repeat(MAX_TITLE_CHARS), sections: ["overview"] }), null);
  });

  test("charts: parsed with the same rules as the chart endpoint; nulls mean 'not set'", () => {
    const parsed = parseReportBody({
      sections: ["charts"],
      charts: [{ type: "bar", x: 1, y: null, agg: "count", limit: 10, bins: null, granularity: null }],
    });
    assert.deepEqual(parsed.charts, [{ type: "bar", x: 1, y: null, aggregation: "count", bins: null, granularity: null, limit: 10 }]);
  });

  test("charts: required with the Charts section, forbidden without it, limited in number and in shape", () => {
    assert.equal(code({ sections: ["charts"] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["charts"], charts: [] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["overview"], charts: [{ type: "bar", x: 1 }] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["charts"], charts: "bar" }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["charts"], charts: [null] }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["charts"], charts: Array(MAX_CHARTS + 1).fill({ type: "bar", x: 1 }) }), "INVALID_REPORT_REQUEST");
    assert.equal(code({ sections: ["charts"], charts: Array(MAX_CHARTS).fill({ type: "bar", x: 1 }) }), null);
    // the chart parser's own errors pass through
    assert.equal(code({ sections: ["charts"], charts: [{ type: "radar", x: 1 }] }), "INVALID_CHART_REQUEST");
    assert.equal(code({ sections: ["charts"], charts: [{ type: "bar" }] }), "INVALID_CHART_REQUEST");
  });
});
