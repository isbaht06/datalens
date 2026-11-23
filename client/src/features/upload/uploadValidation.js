// Quick checks in the browser, so obvious mistakes get feedback before anything is sent.
// The server repeats every check and stays the authority; its messages are shown as-is.

export const DEFAULT_EXTENSIONS = [".csv", ".xlsx"];

/** Lower-case extension including the dot, or '' when there is none. */
export function getExtension(filename) {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot).toLowerCase();
}

/** 1536 -> "1.5 KB". */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Returns null when the file looks fine, otherwise { code, message }.
 * The codes match the server's upload error codes.
 */
export function validateFile(
  file,
  { maxUploadMb, allowedExtensions = DEFAULT_EXTENSIONS } = {},
) {
  const extension = getExtension(file.name);

  if (!allowedExtensions.includes(extension)) {
    return {
      code: "UNSUPPORTED_FILE_TYPE",
      message:
        extension === ".xls"
          ? "Legacy Excel (.xls) files are not supported. Open the file in Excel, save it as .xlsx, and upload it again."
          : "Unsupported file type. Please upload a CSV (.csv) or Excel (.xlsx) file.",
    };
  }
  if (file.size === 0) {
    return {
      code: "EMPTY_FILE",
      message:
        "The file is empty. Upload a file with a header row and at least one row of data.",
    };
  }
  if (maxUploadMb && file.size > maxUploadMb * 1024 * 1024) {
    return {
      code: "FILE_TOO_LARGE",
      message: `The file is larger than the ${maxUploadMb} MB limit. Reduce the file size and try again.`,
    };
  }
  return null;
}
