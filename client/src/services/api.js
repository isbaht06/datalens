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

// Every endpoint wraps its payload as { success, data }; this returns just `data`.
async function get(path) {
  const response = await http.get(path);
  return response.data.data;
}

export const getHealth = () => get("/health");
export const getConfig = () => get("/config");

// Uploads one file (and, for Excel, an optional worksheet name) for validation and parsing.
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
