import { formatBytes } from "../upload/uploadValidation";
import { formatUploadDate } from "./datasetProfile";
import { cardClass } from "./styles";

function Stat({ label, value }) {
  return (
    <div className="min-w-0 rounded-lg bg-app-bg px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      {/* break-words (not truncate): a long value such as the upload date wraps instead of being cut off. */}
      <p className="mt-0.5 wrap-break-word text-lg font-semibold leading-snug text-ink">
        {value}
      </p>
    </div>
  );
}

// Real values saved for this dataset (GET /api/datasets/:id).
// Grid: 2 columns on phones, 3 from tablet width, 6 only on very wide screens (2xl), because six
// columns beside the sidebar are too narrow for the upload date.
export default function DatasetOverview({ dataset }) {
  const status = String(dataset.status ?? "");
  return (
    <section
      className={`${cardClass} space-y-4`}
      aria-labelledby="overview-heading"
    >
      <h2 id="overview-heading" className="text-base font-semibold text-ink">
        Overview
      </h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <Stat label="Rows" value={dataset.rowCount.toLocaleString()} />
        <Stat label="Columns" value={dataset.columnCount.toLocaleString()} />
        <Stat label="File type" value={dataset.fileType.toUpperCase()} />
        <Stat label="Size" value={formatBytes(dataset.sizeBytes)} />
        <Stat label="Uploaded" value={formatUploadDate(dataset.createdAt)} />
        <Stat
          label="Status"
          value={status.charAt(0).toUpperCase() + status.slice(1)}
        />
      </div>
      {dataset.sheetName && (
        <p className="text-sm text-ink">
          <span className="font-medium">Worksheet:</span> {dataset.sheetName}
          {dataset.sheetNames.length > 1 && (
            <span className="text-muted">
              {" "}
              (one of {dataset.sheetNames.length} in the workbook:{" "}
              {dataset.sheetNames.join(", ")})
            </span>
          )}
        </p>
      )}
    </section>
  );
}
