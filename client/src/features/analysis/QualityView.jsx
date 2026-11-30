import { cardClass } from "../datasets/styles";
import { formatNumber, formatPercent } from "./analysisFormat";
import { barWidth, rowPreview } from "./qualityFormat";

// Data Quality tab (FR-04): missing values and exact duplicate rows, from results.missing
// and results.duplicates. Every number comes from the API result.

const TH = "py-2 pr-4 font-medium whitespace-nowrap";
const TD = "py-2 pr-4 whitespace-nowrap";

function SummaryCard({ label, value, hint }) {
  return (
    <div className={cardClass}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function MissingByColumn({ missing }) {
  return (
    <section className={cardClass} aria-labelledby="missing-heading">
      <h2 id="missing-heading" className="text-base font-semibold text-ink">Missing values by column</h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        Blank cells and the placeholders NA, N/A, NULL and NaN count as missing. The uploaded file is never changed.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full max-w-2xl text-left text-sm">
          <caption className="sr-only">Missing cells in each column</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className={TH}>Column</th>
              <th scope="col" className={TH}>Missing</th>
              <th scope="col" className={TH}>Share of rows</th>
            </tr>
          </thead>
          <tbody>
            {missing.columns.map((column) => (
              <tr key={column.index} className="border-b border-line last:border-0">
                <th scope="row" className="max-w-56 truncate py-2 pr-4 font-medium text-ink" title={column.name}>{column.name}</th>
                <td className={TD}>{formatNumber(column.missingCount)}</td>
                <td className="py-2 pr-4">
                  <div className="flex items-center gap-3">
                    <span className="w-14 shrink-0 tabular-nums">{formatPercent(column.missingPercent)}</span>
                    <div className="h-2 w-28 shrink-0 rounded-full bg-line sm:w-40" aria-hidden="true">
                      <div className="h-2 rounded-full bg-warning" style={{ width: `${barWidth(column.missingPercent)}%` }} />
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {missing.missingCells === 0 && (
        <p className="mt-3 text-sm text-success">No missing values were found.</p>
      )}
    </section>
  );
}

function WorstRows({ missing }) {
  if (missing.worstRows.length === 0) return null;
  const capped = missing.rowsWithMissing > missing.worstRows.length;
  return (
    <section className={cardClass} aria-labelledby="worst-rows-heading">
      <h2 id="worst-rows-heading" className="text-base font-semibold text-ink">Rows with missing values</h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        Row numbers match the Data Preview table.{" "}
        {capped ? `Showing the ${missing.worstRows.length} rows with the most missing cells.` : "All affected rows are listed."}
      </p>
      <ul className="flex flex-wrap gap-2 text-sm">
        {missing.worstRows.map((row) => (
          <li key={row.rowNumber} className="rounded-lg border border-line bg-app-bg px-3 py-1.5">
            Row <strong>{formatNumber(row.rowNumber)}</strong>
            <span className="text-muted"> · {formatNumber(row.missingCount)} missing</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Duplicates({ duplicates }) {
  return (
    <section className={cardClass} aria-labelledby="duplicates-heading">
      <h2 id="duplicates-heading" className="text-base font-semibold text-ink">Duplicate rows</h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        A row is a duplicate when every column matches an earlier row after trimming spaces (missing forms count as equal; case matters). The first occurrence is not counted.
      </p>
      {duplicates.duplicateCount === 0 ? (
        <p className="text-sm text-success">No exact duplicate rows were found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Examples of duplicate rows</caption>
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th scope="col" className={TH}>Row</th>
                <th scope="col" className={TH}>Same as row</th>
                <th scope="col" className={TH}>
                  Values ({duplicates.columnNames.slice(0, 6).join(" · ")}
                  {duplicates.columnNames.length > 6 ? " …" : ""})
                </th>
              </tr>
            </thead>
            <tbody>
              {duplicates.examples.map((example) => (
                <tr key={example.rowNumber} className="border-b border-line last:border-0">
                  <td className={TD}>{formatNumber(example.rowNumber)}</td>
                  <td className={TD}>{formatNumber(example.duplicateOfRow)}</td>
                  <td className="py-2 pr-4 wrap-anywhere">{rowPreview(example.values)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {duplicates.duplicateCount > duplicates.examples.length && (
            <p className="mt-3 text-xs text-muted">
              Showing the first {duplicates.examples.length} of {formatNumber(duplicates.duplicateCount)} duplicate rows.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default function QualityView({ missing, duplicates }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Missing cells"
          value={formatNumber(missing.missingCells)}
          hint={`${formatPercent(missing.missingPercent)} of ${formatNumber(missing.totalCells)} cells`}
        />
        <SummaryCard label="Rows with missing values" value={formatNumber(missing.rowsWithMissing)} hint={`${formatNumber(missing.completeRows)} complete rows`} />
        <SummaryCard
          label="Duplicate rows"
          value={formatNumber(duplicates.duplicateCount)}
          hint={`${formatPercent(duplicates.duplicatePercent)} of ${formatNumber(duplicates.rowCount)} rows`}
        />
        <SummaryCard label="Unique rows" value={formatNumber(duplicates.uniqueRowCount)} hint={`${formatNumber(duplicates.repeatedRowGroups)} rows repeat`} />
      </div>
      <MissingByColumn missing={missing} />
      <WorstRows missing={missing} />
      <Duplicates duplicates={duplicates} />
    </div>
  );
}
