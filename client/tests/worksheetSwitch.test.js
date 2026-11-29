import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { switchWorksheet } from "../src/features/upload/worksheetSwitch.js";

const OLD_ID = "a".repeat(24);
const NEW_ID = "b".repeat(24);

describe("switchWorksheet", () => {
  test("uploads the new worksheet first, then deletes the previous dataset", async () => {
    const events = [];
    const outcome = await switchWorksheet({
      upload: async () => {
        events.push("upload");
        return { datasetId: NEW_ID };
      },
      remove: async (id) => {
        events.push(`remove:${id}`);
      },
      previousId: OLD_ID,
    });

    assert.deepEqual(events, ["upload", `remove:${OLD_ID}`]);
    assert.deepEqual(outcome, {
      result: { datasetId: NEW_ID },
      removeError: null,
    });
  });

  test("a failed upload rejects and never deletes the previous dataset", async () => {
    const removed = [];
    await assert.rejects(
      switchWorksheet({
        upload: async () => {
          throw { code: "SHEET_NOT_FOUND", message: "no sheet" };
        },
        remove: async (id) => {
          removed.push(id);
        },
        previousId: OLD_ID,
      }),
      (error) => error.code === "SHEET_NOT_FOUND",
    );
    assert.deepEqual(removed, []);
  });

  test("a failed removal still returns the new dataset, with the error", async () => {
    const failure = { code: "NETWORK_ERROR", message: "down" };
    const outcome = await switchWorksheet({
      upload: async () => ({ datasetId: NEW_ID }),
      remove: async () => {
        throw failure;
      },
      previousId: OLD_ID,
    });
    assert.equal(outcome.result.datasetId, NEW_ID);
    assert.equal(outcome.removeError, failure);
  });

  test("DATASET_NOT_FOUND while removing is fine: it is already gone", async () => {
    const outcome = await switchWorksheet({
      upload: async () => ({ datasetId: NEW_ID }),
      remove: async () => {
        throw { code: "DATASET_NOT_FOUND", message: "gone" };
      },
      previousId: OLD_ID,
    });
    assert.equal(outcome.removeError, null);
  });

  test("without a previous dataset nothing is deleted", async () => {
    let removeCalls = 0;
    const outcome = await switchWorksheet({
      upload: async () => ({ datasetId: NEW_ID }),
      remove: async () => {
        removeCalls += 1;
      },
    });
    assert.equal(removeCalls, 0);
    assert.equal(outcome.removeError, null);
  });

  test("a result with the same id as the previous dataset is never deleted", async () => {
    let removeCalls = 0;
    await switchWorksheet({
      upload: async () => ({ datasetId: OLD_ID }),
      remove: async () => {
        removeCalls += 1;
      },
      previousId: OLD_ID,
    });
    assert.equal(removeCalls, 0);
  });
});
