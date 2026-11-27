import crypto from "node:crypto";

// In-memory stand-in for the real dataset service (decision D31).
// It records what the controller sent and writes nothing to disk or MongoDB.
// This file is a helper, not a test: `node --test` does not run it.
export function createFakeDatasetService() {
  const saved = [];
  return {
    saved,
    async createDataset(input) {
      const datasetId = crypto.randomBytes(12).toString("hex");
      saved.push({ datasetId, ...input });
      return {
        datasetId,
        status: "uploaded",
        createdAt: new Date().toISOString(),
      };
    },
  };
}
