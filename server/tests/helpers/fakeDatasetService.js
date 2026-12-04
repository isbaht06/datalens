import crypto from "node:crypto";

// Stand-in for the real dataset service (decision D31). It writes nothing to disk or MongoDB.
// `saved` and `calls` record what the controllers sent. Tests can pass `overrides`, for
// example { getDataset: async (id) => ({ ... }) }, to control what a method returns or throws.
// This file is a helper, not a test: `node --test` does not run it.
export function createFakeDatasetService(overrides = {}) {
  const saved = [];
  const calls = {
    listDatasets: [],
    getDataset: [],
    getDatasetRows: [],
    getDatasetRowsRequests: [], // the parsed Explorer request of each rows call (Day 8)
    getDatasetColumns: [],
    deleteDataset: [],
  };

  return {
    saved,
    calls,

    async createDataset(input) {
      const datasetId = crypto.randomBytes(12).toString("hex");
      saved.push({ datasetId, ...input });
      return {
        datasetId,
        status: "uploaded",
        createdAt: new Date().toISOString(),
      };
    },

    async listDatasets(paging) {
      calls.listDatasets.push(paging);
      if (overrides.listDatasets) return overrides.listDatasets(paging);
      return {
        datasets: [],
        page: paging.page,
        limit: paging.limit,
        totalDatasets: 0,
        totalPages: 0,
      };
    },

    async getDataset(id) {
      calls.getDataset.push(id);
      if (overrides.getDataset) return overrides.getDataset(id);
      return { datasetId: id };
    },

    async getDatasetRows(id, paging, request = null) {
      calls.getDatasetRows.push({ id, ...paging });
      calls.getDatasetRowsRequests.push(request);
      if (overrides.getDatasetRows) return overrides.getDatasetRows(id, paging, request);
      return {
        datasetId: id,
        sheetName: null,
        page: paging.page,
        limit: paging.limit,
        totalRows: 0,
        totalPages: 0,
        rows: [],
      };
    },

    async getDatasetColumns(id) {
      calls.getDatasetColumns.push(id);
      if (overrides.getDatasetColumns) return overrides.getDatasetColumns(id);
      return { datasetId: id, sheetName: null, rowCount: 0, columnCount: 0, columns: [] };
    },

    async deleteDataset(id) {
      calls.deleteDataset.push(id);
      if (overrides.deleteDataset) return overrides.deleteDataset(id);
      return { datasetId: id, deleted: true };
    },
  };
}
