import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITY_LABELS, activityLabel, activityLink } from "../src/features/activity/activityFormat.js";
import { describeDeleteError, isAlreadyDeleted } from "../src/utils/deleteRules.js";

describe("activityLink", () => {
  const base = { datasetId: "d1", reportId: null };
  test("a report event opens the report, an analysis event the Analysis page, an upload the preview", () => {
    assert.equal(activityLink({ ...base, type: "report_generated", reportId: "r9" }), "/reports/r9");
    assert.equal(activityLink({ ...base, type: "analysis_completed" }), "/datasets/d1/analysis");
    assert.equal(activityLink({ ...base, type: "dataset_uploaded" }), "/datasets/d1");
  });
  test("a report event without a report id falls back to the dataset", () => {
    assert.equal(activityLink({ ...base, type: "report_generated" }), "/datasets/d1");
  });
  test("ids are URL-encoded", () => {
    assert.equal(activityLink({ type: "dataset_uploaded", datasetId: "a/b" }), "/datasets/a%2Fb");
  });
});

describe("activityLabel", () => {
  test("names the three event types and tolerates an unknown one", () => {
    assert.equal(Object.keys(ACTIVITY_LABELS).length, 3);
    assert.equal(activityLabel("report_generated"), "Report generated");
    assert.equal(activityLabel("something_new"), "Activity");
  });
});

describe("delete rules", () => {
  test("an already-deleted answer counts as success; other errors do not", () => {
    assert.equal(isAlreadyDeleted({ code: "DATASET_NOT_FOUND" }), true);
    assert.equal(isAlreadyDeleted({ code: "REPORT_NOT_FOUND" }), true);
    for (const code of ["NETWORK_ERROR", "REPORT_DELETE_FAILED", "DATABASE_UNAVAILABLE", "INTERNAL_ERROR"]) {
      assert.equal(isAlreadyDeleted({ code }), false);
    }
    assert.equal(isAlreadyDeleted(null), false);
    assert.equal(isAlreadyDeleted(undefined), false);
  });

  test("the failure text keeps the server message and says that a retry is safe", () => {
    const dataset = describeDeleteError({ message: "The database is not available right now." }, "dataset");
    assert.match(dataset, /^The database is not available right now\./);
    assert.match(dataset, /finishes any part that was left over/);
    assert.match(describeDeleteError({ message: "Nope." }, "report"), /^Nope\. Press Delete again to retry\.$/);
    assert.match(describeDeleteError(null, "report"), /did not work/);
  });
});
