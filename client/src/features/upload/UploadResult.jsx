import { CircleCheck } from "lucide-react";
import { formatBytes } from "./uploadValidation";
import Button from "../../components/ui/Button";

const cardClass = "rounded-2xl border border-line bg-surface p-6 shadow-card";
const REASON_TEXT = { blank: "blank header", duplicate: "duplicate header" };

const isMissing = (value) =>
  value === null || value === undefined || String(value).trim() === "";

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-app-bg px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 truncate text-lg font-semibold text-ink">{value}</p>
    </div>
  );
}

// State "success": the real values returned by the server for the uploaded file.
export default function UploadResult({
  result,
  onSheetChange,
  onUploadAnother,
  notice,
  switchError,
}) {
  const hasSeveralSheets = result.sheetNames.length > 1;

  return (
    <div className="space-y-6">
      {switchError && (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-ink"
        >
          Could not switch worksheet: {switchError.message} The dataset below is
          unchanged.
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-ink"
        >
          {notice}
        </div>
      )}
      <section className={`${cardClass} space-y-5`}>
        <div className="flex items-start gap-3">
          <CircleCheck
            size={24}
            className="mt-0.5 shrink-0 text-success"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink">
              File validated and saved
            </h2>
            <p className="truncate text-sm text-muted">{result.fileName}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Rows" value={result.rowCount.toLocaleString()} />
          <Stat label="Columns" value={result.columnCount.toLocaleString()} />
          <Stat label="File type" value={result.fileType.toUpperCase()} />
          <Stat label="Size" value={formatBytes(result.sizeBytes)} />
        </div>

        {result.sheetName && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label htmlFor="worksheet" className="font-medium text-ink">
              Worksheet
            </label>
            {hasSeveralSheets ? (
              <select
                id="worksheet"
                value={result.sheetName}
                onChange={(event) => onSheetChange(event.target.value)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {result.sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-ink">{result.sheetName}</span>
            )}
            {hasSeveralSheets && (
              <span className="text-xs text-muted">
                This workbook has {result.sheetNames.length} worksheets. The
                first one is used unless you choose another.
              </span>
            )}
          </div>
        )}
      </section>

      <section className={cardClass}>
        <h2 className="mb-3 text-base font-semibold text-ink">Columns</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th className="py-2 pr-4 font-medium">#</th>
                <th className="py-2 pr-4 font-medium">Column name</th>
                <th className="py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {result.columns.map((column) => (
                <tr
                  key={column.index}
                  className="border-b border-line last:border-0"
                >
                  <td className="py-2 pr-4 text-muted">{column.index + 1}</td>
                  <td className="py-2 pr-4 font-medium text-ink">
                    {column.name}
                  </td>
                  <td className="py-2 text-xs text-muted">
                    {column.renamed
                      ? `Renamed (${REASON_TEXT[column.reason] ?? column.reason}); original: ${
                          column.originalName === "" ||
                          column.originalName === null
                            ? "(blank)"
                            : `"${column.originalName}"`
                        }`
                      : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={cardClass}>
        <h2 className="mb-1 text-base font-semibold text-ink">Data preview</h2>
        <p className="mb-3 text-xs text-muted">
          First {result.preview.length} of {result.rowCount.toLocaleString()}{" "}
          rows. Empty cells are highlighted.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th className="py-2 pr-4 font-medium">#</th>
                {result.columns.map((column) => (
                  <th
                    key={column.index}
                    className="whitespace-nowrap py-2 pr-4 font-medium"
                  >
                    {column.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.preview.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-b border-line last:border-0"
                >
                  <td className="py-2 pr-4 text-muted">{rowIndex + 1}</td>
                  {result.columns.map((column) => {
                    const value = row[column.index];
                    return isMissing(value) ? (
                      <td
                        key={column.index}
                        className="bg-warning/10 py-2 pr-4 text-muted"
                      >
                        —
                      </td>
                    ) : (
                      <td
                        key={column.index}
                        className="whitespace-nowrap py-2 pr-4 text-ink"
                      >
                        {String(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onUploadAnother}
          className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-app-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Upload another file
        </button>
        <Button to={`/datasets/${encodeURIComponent(result.datasetId)}`}>
          Continue to dataset
        </Button>
        <span className="text-xs text-muted">
          Saved. You can open it again later from My Datasets.
        </span>
      </div>
    </div>
  );
}
