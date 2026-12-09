import multer from "multer";
import { config } from "../config/env.js";
import { uploadError } from "../utils/uploadErrors.js";
import { getExtension } from "../services/parsing/parserSelector.js";

// Receives ONE file in the "file" form field and keeps it in memory (Day 4 will save it to disk).
// Multer stops reading as soon as the size limit is passed, so oversized files are never buffered.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxUploadMb * 1024 * 1024,
    files: 1,
    fields: 5, // the optional "sheet" field, with room to spare
  },
  defParamCharset: "utf8",

  // Rejects other file types BEFORE the file is read. The extension is only a first check:
  // the parser still verifies the real content (it never trusts the name or MIME type).
  fileFilter(req, file, callback) {
    const extension = getExtension(file.originalname);
    if (!config.allowedExtensions.includes(extension)) {
      return callback(uploadError("UNSUPPORTED_FILE_TYPE", { extension }));
    }
    return callback(null, true);
  },
}).single("file");

/** Express middleware: runs Multer and turns its errors into our standard upload errors. */
export function receiveUpload(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(
          uploadError("FILE_TOO_LARGE", { maxUploadMb: config.maxUploadMb }),
        );
      }
      return next(uploadError("INVALID_UPLOAD")); // wrong field name, too many files, ...
    }
    return next(error); // our own AppError from fileFilter, or an unexpected error
  });
}
