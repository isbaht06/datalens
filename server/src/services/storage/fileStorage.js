import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

// Durable storage for ORIGINAL uploaded files (decisions D29 and D30).
//
// Safety rules:
//  - The stored name is built ONLY from a dataset id and a file type: "<24-hex id>.csv|xlsx".
//    The user's own filename is never used, so it cannot cause path traversal.
//  - Every function re-checks the name against a strict pattern before touching the disk.
//  - Files are written exactly as received and never overwritten.
//
// Every function takes an optional `baseDir` (default: the configured upload folder) so
// tests can use a temporary folder instead of the real server/uploads.

const DATASET_ID_PATTERN = /^[a-f0-9]{24}$/;
const STORED_NAME_PATTERN = /^[a-f0-9]{24}\.(csv|xlsx)$/;
const FILE_TYPES = ["csv", "xlsx"];

/** Builds "<id>.<fileType>". Throws a plain Error on bad input (a programming mistake). */
export function buildStoredFileName(datasetId, fileType) {
  const id = String(datasetId);
  if (!DATASET_ID_PATTERN.test(id)) {
    throw new Error("Invalid dataset id for file storage.");
  }
  if (!FILE_TYPES.includes(fileType)) {
    throw new Error(`Invalid file type for storage: ${fileType}`);
  }
  return `${id}.${fileType}`;
}

/** Full path of a stored file. Rejects any name that is not exactly "<24-hex id>.<ext>". */
export function resolveStoredPath(storedFileName, baseDir = config.uploadDir) {
  if (
    typeof storedFileName !== "string" ||
    !STORED_NAME_PATTERN.test(storedFileName)
  ) {
    throw new Error("Invalid stored file name.");
  }
  const root = path.resolve(baseDir);
  const fullPath = path.join(root, storedFileName);
  // Second guard: the file must sit directly inside the storage folder.
  if (path.dirname(fullPath) !== root) {
    throw new Error("Stored file path escapes the storage folder.");
  }
  return fullPath;
}

/**
 * Saves the original upload, unchanged, as <datasetId>.<fileType>.
 * Creates the folder if needed and refuses to overwrite an existing file.
 * @returns {Promise<string>} the stored file name
 */
export async function saveOriginalFile(
  { datasetId, fileType, buffer },
  baseDir = config.uploadDir,
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("saveOriginalFile needs a non-empty Buffer.");
  }
  const storedFileName = buildStoredFileName(datasetId, fileType);
  const fullPath = resolveStoredPath(storedFileName, baseDir);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  try {
    // flag "wx": create the file, fail if it already exists.
    await fs.writeFile(fullPath, buffer, { flag: "wx" });
  } catch (error) {
    // Remove a partly written file, but never delete a file that already existed.
    if (error.code !== "EEXIST") await fs.rm(fullPath, { force: true });
    throw error;
  }
  return storedFileName;
}

/** Reads a stored file back as a Buffer. Throws STORED_FILE_MISSING (404) if it is gone. */
export async function readOriginalFile(
  storedFileName,
  baseDir = config.uploadDir,
) {
  const fullPath = resolveStoredPath(storedFileName, baseDir);
  try {
    return await fs.readFile(fullPath);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new AppError(
        404,
        "STORED_FILE_MISSING",
        "The stored file for this dataset could not be found.",
      );
    }
    throw error;
  }
}

/** Deletes a stored file. Returns true if it was deleted, false if it did not exist. */
export async function deleteOriginalFile(
  storedFileName,
  baseDir = config.uploadDir,
) {
  const fullPath = resolveStoredPath(storedFileName, baseDir);
  try {
    await fs.unlink(fullPath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}
