import { AppError } from "../utils/AppError.js";

// Runs when no route matched.
export function notFoundHandler(req, res, next) {
  next(
    new AppError(
      404,
      "NOT_FOUND",
      `Route not found: ${req.method} ${req.path}`,
    ),
  );
}

// Central error handler: always answers with { success:false, error:{code,message} }.
// Stack traces are logged on the server and never sent to the client.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "Something went wrong on the server. Please try again.";

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
  } else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "The request body is not valid JSON.";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "The request body is too large.";
  } else {
    console.error("Unhandled error:", err);
  }

  res.status(statusCode).json({ success: false, error: { code, message } });
}
