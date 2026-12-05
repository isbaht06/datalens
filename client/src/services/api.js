import axios from "axios";

// Base URL comes from client/.env (VITE_API_BASE_URL); the fallback matches the server default.
const baseURL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

const http = axios.create({
  baseURL,
  timeout: 15000,
  headers: { Accept: "application/json" },
});

// Turns any axios failure into one predictable shape: { code, message, status }.
function toApiError(error) {
  const apiError = error.response?.data?.error;
  if (apiError) {
    return {
      code: apiError.code,
      message: apiError.message,
      status: error.response.status,
    };
  }
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return {
      code: "TIMEOUT",
      message: "The server took too long to respond. Please try again.",
      status: 0,
    };
  }
  if (!error.response) {
    return {
      code: "NETWORK_ERROR",
      message:
        "Cannot reach the DataLens server. Check that the backend is running and try again.",
      status: 0,
    };
  }
  return {
    code: "UNKNOWN_ERROR",
    message: `Unexpected server response (${error.response.status}).`,
    status: error.response.status,
  };
}

http.interceptors.response.use(
  (response) => response,
  (error) => Promise.reject(toApiError(error)),
);

// Every endpoint wraps its payload as { success, data }; these return just `data`.
// `params` become the query string (axios encodes them).
async function get(path, params) {
  const response = await http.get(path, { params });
  return response.data.data;
}

export const getHealth = () => get("/health");
export const getConfig = () => get("/config");

// Dataset history, newest first: { datasets, page, limit, totalDatasets, totalPages }.
export const getDatasets = ({ page = 1, limit = 10 } = {}) =>
  get("/datasets", { page, limit });

// One dataset's metadata and column profile (including the detected column types).
export const getDataset = (id) => get(`/datasets/${encodeURIComponent(id)}`);

// One page of the dataset's real rows: { rows: [{ rowNumber, values, missing }], page, totalRows, ... }.
// `params` may also carry the Data Explorer options (search, searchColumn, sortBy, sortDir,
// filters, hasMissing), see features/explorer/explorerQuery.js; the server applies them to
// ALL rows and totalRows is then the number of matching rows.
export const getDatasetRows = (id, params = {}) =>
  get(`/datasets/${encodeURIComponent(id)}/rows`, { page: 1, limit: 25, ...params });

// Per-column details for the Data Explorer (type, valid/missing counts, statistics, values).
export const getDatasetColumns = (id) => get(`/datasets/${encodeURIComponent(id)}/columns`);

// Deletes a dataset and its stored file. Resolves to { datasetId, deleted: true }.
export async function deleteDataset(id) {
  const response = await http.delete(`/datasets/${encodeURIComponent(id)}`);
  return response.data.data;
}

// Newest stored analysis of a dataset. Rejects with code ANALYSIS_NOT_FOUND if never analyzed.
export const getAnalysis = (id) => get(`/datasets/${encodeURIComponent(id)}/analysis`);

// One chart, calculated on demand from the dataset's real rows. `params` come from
// buildChartParams() (features/charts/chartRules.js). An unsuitable selection rejects with
// code INVALID_CHART_REQUEST and a readable message.
export const getChart = (id, params) => get(`/datasets/${encodeURIComponent(id)}/charts`, params);

// AI assistant (Days 9-10). Asking can take a while (Gemini plus server-side calculations), so the
// timeout is longer than the 15 s default. Resolves to the Day 9 answer fields plus
// { conversationId, conversation, userMessage, assistantMessage }.
export async function askAssistant(id, { message, conversationId }) {
  const body = conversationId ? { message, conversationId } : { message };
  const response = await http.post(`/datasets/${encodeURIComponent(id)}/chat`, body, { timeout: 60000 });
  return response.data.data;
}

// Saved conversations of a dataset, newest activity first: { datasetId, conversations, total }.
export const getConversations = (id) => get(`/datasets/${encodeURIComponent(id)}/conversations`);

// One saved conversation with all its messages: { datasetId, conversation, messages }.
export const getConversation = (id, conversationId) =>
  get(`/datasets/${encodeURIComponent(id)}/conversations/${encodeURIComponent(conversationId)}`);

// Deletes a conversation and its messages. Resolves to { conversationId, deleted: true }.
export async function deleteConversation(id, conversationId) {
  const response = await http.delete(
    `/datasets/${encodeURIComponent(id)}/conversations/${encodeURIComponent(conversationId)}`,
  );
  return response.data.data;
}

// Runs the analysis on the server and resolves to the new version. Large files can take a
// while, so the timeout is longer than the 15 s default.
export async function runAnalysis(id) {
  const response = await http.post(
    `/datasets/${encodeURIComponent(id)}/analyze`,
    null,
    { timeout: 120000 },
  );
  return response.data.data;
}

// Uploads one file (and, for Excel, an optional worksheet name) for validation, parsing and saving.
// onProgress receives a number from 0 to 100 while the file is being sent.
export async function uploadDataset(file, { sheet, onProgress } = {}) {
  const form = new FormData();
  if (sheet) form.append("sheet", sheet); // text field first, then the file
  form.append("file", file);

  const response = await http.post("/datasets/upload", form, {
    timeout: 120000, // uploads can take longer than the 15 s default
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    },
  });
  return response.data.data;
}

export default http;
