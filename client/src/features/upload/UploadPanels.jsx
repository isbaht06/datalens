import { CircleAlert, FileSpreadsheet, LoaderCircle, X } from "lucide-react";
import { formatBytes } from "./uploadValidation";

const cardClass = "rounded-2xl border border-line bg-surface p-6 shadow-card";
const primaryButton =
  "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const secondaryButton =
  "rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-app-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function FileSummary({ file }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
        <FileSpreadsheet size={22} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
        <p className="text-xs text-muted">{formatBytes(file.size)}</p>
      </div>
    </div>
  );
}

// State "file selected": the file passed the quick browser checks and waits for the user.
export function SelectedFile({ file, onUpload, onRemove }) {
  return (
    <section
      className={`${cardClass} flex flex-wrap items-center justify-between gap-4`}
    >
      <FileSummary file={file} />
      <div className="flex gap-3">
        <button type="button" onClick={onRemove} className={secondaryButton}>
          <X size={14} className="mr-1 inline" aria-hidden="true" />
          Remove
        </button>
        <button type="button" onClick={onUpload} className={primaryButton}>
          Upload and validate
        </button>
      </div>
    </section>
  );
}

// State "uploading": a progress bar, then "processing" while the server reads the file.
export function UploadProgress({ file, progress }) {
  const sending = progress < 100;
  return (
    <section className={`${cardClass} space-y-4`} aria-live="polite">
      <FileSummary file={file} />
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label="Upload progress"
        className="h-2 overflow-hidden rounded-full bg-primary-soft"
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="flex items-center gap-2 text-sm text-muted">
        <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
        {sending ? `Uploading… ${progress}%` : "Checking and reading the file…"}
      </p>
    </section>
  );
}

const ERROR_TITLES = {
  UNSUPPORTED_FILE_TYPE: "Unsupported file type",
  EMPTY_FILE: "The file is empty",
  FILE_TOO_LARGE: "The file is too large",
  NETWORK_ERROR: "Server not reachable",
  TIMEOUT: "The server took too long",
};

// States "invalid format", "empty file" and "upload failed". The message comes from the
// server (or from the quick browser checks) and is shown exactly as written.
export function UploadError({ error, file, onRetry, onReset }) {
  const title = ERROR_TITLES[error.code] ?? "Upload failed";
  // A browser-side rejection cannot succeed by retrying the same file.
  const canRetry = Boolean(file) && !error.local;

  return (
    <section
      role="alert"
      className="rounded-2xl border border-danger/30 bg-danger/5 p-6"
    >
      <div className="flex items-start gap-3">
        <CircleAlert
          size={22}
          className="mt-0.5 shrink-0 text-danger"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {file && <p className="truncate text-xs text-muted">{file.name}</p>}
          <p className="text-sm text-ink">{error.message}</p>
          <p className="text-xs text-muted">Error code: {error.code}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        {canRetry && (
          <button type="button" onClick={onRetry} className={primaryButton}>
            Try again
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          className={canRetry ? secondaryButton : primaryButton}
        >
          Choose another file
        </button>
      </div>
    </section>
  );
}
