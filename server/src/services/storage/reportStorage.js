import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../../config/env.js";
import { reportError } from "../../utils/reportErrors.js";

// Durable storage for generated PDF reports (Day 11), same safety rules as fileStorage.js:
//  - The stored name is built ONLY from a report id: "<24-hex id>.pdf". No user text is ever used.
//  - Every function re-checks the name against a strict pattern before touching the disk.
//  - A PDF is written once and never overwritten (flag "wx").
// Every function takes an optional `baseDir` (default: the configured report folder) so tests can
// use a temporary folder. This folder is separate from server/uploads (the original datasets).

const REPORT_ID_PATTERN = /^[a-f0-9]{24}$/;
const STORED_NAME_PATTERN = /^[a-f0-9]{24}\.pdf$/;

/** Builds "<id>.pdf". Throws a plain Error on a bad id (a programming mistake). */
export function buildReportFileName(reportId) {
  const id = String(reportId);
  if (!REPORT_ID_PATTERN.test(id)) throw new Error("Invalid report id for file storage.");
  return `${id}.pdf`;
}

/** Full path of a stored PDF. Rejects any name that is not exactly "<24-hex id>.pdf". */
export function resolveReportPath(storedFileName, baseDir = config.reportDir) {
  if (typeof storedFileName !== "string" || !STORED_NAME_PATTERN.test(storedFileName)) {
    throw new Error("Invalid stored report file name.");
  }
  const root = path.resolve(baseDir);
  const fullPath = path.join(root, storedFileName);
  if (path.dirname(fullPath) !== root) throw new Error("Stored report path escapes the report folder.");
  return fullPath;
}

/** Saves the PDF bytes as <reportId>.pdf. Creates the folder if needed; never overwrites. */
export async function saveReportFile(reportId, buffer, baseDir = config.reportDir) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error("saveReportFile needs a non-empty Buffer.");
  const storedFileName = buildReportFileName(reportId);
  const fullPath = resolveReportPath(storedFileName, baseDir);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  try {
    await fs.writeFile(fullPath, buffer, { flag: "wx" });
  } catch (error) {
    // Remove a partly written file, but never delete a file that already existed.
    if (error.code !== "EEXIST") await fs.rm(fullPath, { force: true });
    throw error;
  }
  return storedFileName;
}

/** Reads a stored PDF. Throws REPORT_FILE_MISSING (404) if it is gone. */
export async function readReportFile(storedFileName, baseDir = config.reportDir) {
  const fullPath = resolveReportPath(storedFileName, baseDir);
  try {
    return await fs.readFile(fullPath);
  } catch (error) {
    if (error.code === "ENOENT") throw reportError("REPORT_FILE_MISSING");
    throw error;
  }
}

/** Deletes a stored PDF. Returns true if it was deleted, false if it did not exist. */
export async function deleteReportFile(storedFileName, baseDir = config.reportDir) {
  const fullPath = resolveReportPath(storedFileName, baseDir);
  try {
    await fs.unlink(fullPath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}
