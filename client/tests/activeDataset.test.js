import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVE_DATASET_KEY,
  clearActiveDatasetId,
  getActiveDatasetId,
  setActiveDatasetId,
} from "../src/utils/activeDataset.js";

// A stand-in for window.localStorage, so these tests need no browser.
function fakeStorage() {
  const data = new Map();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const ID = "a".repeat(24);
const OTHER = "b".repeat(24);

describe("active dataset storage", () => {
  test("returns null when nothing is stored", () => {
    assert.equal(getActiveDatasetId(fakeStorage()), null);
  });

  test("remembers the id that was set", () => {
    const storage = fakeStorage();
    setActiveDatasetId(ID, storage);
    assert.equal(getActiveDatasetId(storage), ID);
    assert.equal(storage.data.get(ACTIVE_DATASET_KEY), ID);
  });

  test("ignores empty and non-string ids", () => {
    const storage = fakeStorage();
    for (const value of ["", null, undefined, 42, {}])
      setActiveDatasetId(value, storage);
    assert.equal(getActiveDatasetId(storage), null);
  });

  test("clear removes the stored id", () => {
    const storage = fakeStorage();
    setActiveDatasetId(ID, storage);
    clearActiveDatasetId(undefined, storage);
    assert.equal(getActiveDatasetId(storage), null);
  });

  test("clear with an id only removes it when that dataset is the active one", () => {
    const storage = fakeStorage();
    setActiveDatasetId(ID, storage);

    clearActiveDatasetId(OTHER, storage);
    assert.equal(
      getActiveDatasetId(storage),
      ID,
      "a different dataset must not clear it",
    );

    clearActiveDatasetId(ID, storage);
    assert.equal(getActiveDatasetId(storage), null);
  });

  test("blocked storage never throws", () => {
    const blocked = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
      removeItem() {
        throw new Error("blocked");
      },
    };
    assert.equal(getActiveDatasetId(blocked), null);
    assert.doesNotThrow(() => setActiveDatasetId(ID, blocked));
    assert.doesNotThrow(() => clearActiveDatasetId(ID, blocked));
    assert.doesNotThrow(() => clearActiveDatasetId(undefined, blocked));
  });
});
