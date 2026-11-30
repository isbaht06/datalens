import { cardClass } from "../datasets/styles";
import { formatNumber, formatPercent } from "./analysisFormat";
import { skipReasonText } from "./qualityFormat";

// Outliers tab (FR-05): potential outliers by the IQR rule, from results.outliers.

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

export default function OutliersView({ outliers }) {
  const withOutliers = outliers.columns.filter((column) => column.status === "analyzed" && column.outlierCount > 0);

  return (
    <div className="space-y-6">
      <p role="note" className="rounded-lg border border-line bg-primary-soft px-4 py-3 text-sm text-ink">
        Outliers are <strong>potential anomalies, not errors</strong>. A value is flagged when it lies more than {outliers.multiplier} × IQR
        below Q1 or above Q3. Nothing is removed or changed in your data.
      </p>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard label="Columns checked" value={formatNumber(outliers.analyzedCount)} hint="numeric measures only" />
        <SummaryCard label="Columns skipped" value={formatNumber(outliers.skippedCount)} />
        <SummaryCard label="Columns with outliers" value={formatNumber(outliers.columnsWithOutliers)} />
        <SummaryCard label="Potential outliers" value={formatNumber(outliers.totalOutliers)} />
      </div>

      {outliers.columns.length === 0 ? (
        <p role="note" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink">
          This dataset has no numeric columns, so there is nothing to check for outliers.
        </p>
      ) : (
        <section className={cardClass} aria-labelledby="outlier-table-heading">
          <h2 id="outlier-table-heading" className="text-base font-semibold text-ink">Fences by column</h2>
          <p className="mb-3 mt-1 text-xs text-muted">
            Missing cells are ignored. A column needs at least {outliers.minValues} valid values and an IQR above 0.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">IQR outlier fences of each numeric column</caption>
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  {["Column", "Valid", "Q1", "Q3", "IQR", "Lower fence", "Upper fence", "Below", "Above", "Outliers"].map((h) => (
                    <th key={h} scope="col" className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {outliers.columns.map((column) =>
                  column.status === "analyzed" ? (
                    <tr key={column.index} className="border-b border-line last:border-0">
                      <th scope="row" className="max-w-56 truncate py-2 pr-4 font-medium text-ink" title={column.name}>{column.name}</th>
                      <td className={TD}>{formatNumber(column.validCount)}</td>
                      <td className={TD}>{formatNumber(column.q1)}</td>
                      <td className={TD}>{formatNumber(column.q3)}</td>
                      <td className={TD}>{formatNumber(column.iqr)}</td>
                      <td className={TD}>{formatNumber(column.lowerFence)}</td>
                      <td className={TD}>{formatNumber(column.upperFence)}</td>
                      <td className={TD}>{formatNumber(column.lowCount)}</td>
                      <td className={TD}>{formatNumber(column.highCount)}</td>
                      <td className={TD}>
                        {formatNumber(column.outlierCount)}{" "}
                        <span className="text-xs text-muted">({formatPercent(column.outlierPercent)})</span>
                      </td>
                    </tr>
                  ) : (
                    <tr key={column.index} className="border-b border-line last:border-0">
                      <th scope="row" className="max-w-56 truncate py-2 pr-4 font-medium text-ink" title={column.name}>{column.name}</th>
                      <td className={TD}>{formatNumber(column.validCount)}</td>
                      <td colSpan={8} className="py-2 text-muted">Skipped: {skipReasonText(column.reason, outliers.minValues)}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {withOutliers.map((column) => (
        <section key={column.index} className={cardClass} aria-label={`Outliers in ${column.name}`}>
          <h2 className="text-base font-semibold text-ink wrap-anywhere">Outliers in {column.name}</h2>
          <p className="mb-3 mt-1 text-xs text-muted">
            Furthest from the fences first. Row numbers match the Data Preview table.
          </p>
          <ul className="flex flex-wrap gap-2 text-sm">
            {column.examples.map((example) => (
              <li key={example.rowNumber} className="rounded-lg border border-line bg-app-bg px-3 py-1.5">
                Row <strong>{formatNumber(example.rowNumber)}</strong>: {formatNumber(example.value)}
                <span className="text-muted"> · {example.side === "high" ? "above upper fence" : "below lower fence"}</span>
              </li>
            ))}
          </ul>
          {column.outlierCount > column.examples.length && (
            <p className="mt-3 text-xs text-muted">
              Showing {column.examples.length} of {formatNumber(column.outlierCount)} outliers.
            </p>
          )}
        </section>
      ))}

      {outliers.analyzedCount > 0 && outliers.totalOutliers === 0 && (
        <p className="text-sm text-success">No potential outliers were found in the checked columns.</p>
      )}
    </div>
  );
}
