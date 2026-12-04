import { useState } from "react";
import { ArrowDown, ArrowUp, Filter } from "lucide-react";
import ColumnTypeBadge from "../datasets/ColumnTypeBadge";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import { cardClass, smallLinkButton } from "../datasets/styles";
import { formatDays, formatNumber, formatPercent } from "../analysis/analysisFormat";

const TH = "py-2 pr-4 font-medium";
const TD = "py-2 pr-4 text-ink";

function Fact({ label, value }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-ink wrap-anywhere">{value}</dd>
    </div>
  );
}

// Type-specific facts. They are the Day 5 statistics (server StatisticsStrategy), unchanged.
function Facts({ column }) {
  const d = column.details;
  const common = [
    <Fact key="valid" label="Valid values" value={formatNumber(column.validCount)} />,
    <Fact key="missing" label="Missing values" value={`${formatNumber(column.missingCount)} (${formatPercent(column.missingPercent)})`} />,
  ];
  switch (d.kind) {
    case "numeric":
      return [...common, ["Minimum", d.min], ["Q1", d.q1], ["Median", d.median], ["Q3", d.q3], ["Maximum", d.max], ["Mean", d.mean], ["Standard deviation", d.stdDev]].map((item) =>
        Array.isArray(item) ? <Fact key={item[0]} label={item[0]} value={formatNumber(item[1])} /> : item,
      );
    case "date":
      return [...common, <Fact key="e" label="Earliest" value={d.earliest} />, <Fact key="l" label="Latest" value={d.latest} />, <Fact key="s" label="Span" value={formatDays(d.spanDays)} />, <Fact key="d" label="Distinct dates" value={formatNumber(d.distinctCount)} />];
    case "boolean":
      return [...common, <Fact key="t" label="True" value={formatNumber(d.trueCount)} />, <Fact key="f" label="False" value={formatNumber(d.falseCount)} />];
    case "identifier":
      return [...common, <Fact key="d" label="Distinct values" value={formatNumber(d.distinctCount)} />, <Fact key="u" label="All unique" value={d.isUnique ? "Yes" : "No"} />];
    case "categorical":
      return [...common, <Fact key="d" label="Distinct values" value={formatNumber(d.distinctCount)} />];
    default:
      return [...common, <Fact key="n" label="Details" value="No values to describe" />];
  }
}

// The "Columns" tab: one row per column with real counts, and a details card for the chosen
// column. Actions send the column to the Records tab as a filter or a sort.
export default function ColumnExplorer({ profile, onFilter, onSort }) {
  const [chosen, setChosen] = useState(null);

  if (profile.status === "idle" || profile.status === "loading") return <LoadingPanel label="Reading all columns…" />;
  if (profile.status === "error") return <ErrorPanel title="Could not load the column details" error={profile.error} onRetry={profile.reload} />;

  const columns = profile.data.columns;
  const column = columns.find((c) => c.index === chosen) ?? null;

  return (
    <section className={cardClass} aria-labelledby="columns-heading">
      <h2 id="columns-heading" className="text-base font-semibold text-ink">Columns</h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        {columns.length} columns and {profile.data.rowCount.toLocaleString("en-US")} rows, calculated from your file. Choose a column for details.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Columns of this dataset</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className={TH}>Column</th>
              <th scope="col" className={TH}>Type</th>
              <th scope="col" className={TH}>Valid</th>
              <th scope="col" className={TH}>Missing</th>
              <th scope="col" className={TH}><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          <tbody>
            {columns.map((c) => (
              <tr key={c.index} className={`border-b border-line last:border-0 ${c.index === chosen ? "bg-primary-soft" : ""}`}>
                <th scope="row" className={`${TD} font-semibold wrap-anywhere`}>{c.name}</th>
                <td className={TD}><ColumnTypeBadge type={c.type} /></td>
                <td className={TD}>{formatNumber(c.validCount)}</td>
                <td className={TD}>{formatNumber(c.missingCount)} ({formatPercent(c.missingPercent)})</td>
                <td className={TD}>
                  <button type="button" aria-pressed={c.index === chosen} onClick={() => setChosen(c.index === chosen ? null : c.index)} className={smallLinkButton}>
                    {c.index === chosen ? "Hide details" : "Details"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {column && (
        <div className="mt-5 rounded-xl border border-line bg-app-bg p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <span className="wrap-anywhere">{column.name}</span> <ColumnTypeBadge type={column.type} />
            </h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onFilter(column.index)} className={`${smallLinkButton} inline-flex items-center gap-1.5`}>
                <Filter size={14} aria-hidden="true" /> Filter records
              </button>
              <button type="button" onClick={() => onSort(column.index, "asc")} className={`${smallLinkButton} inline-flex items-center gap-1.5`}>
                <ArrowUp size={14} aria-hidden="true" /> Sort ascending
              </button>
              <button type="button" onClick={() => onSort(column.index, "desc")} className={`${smallLinkButton} inline-flex items-center gap-1.5`}>
                <ArrowDown size={14} aria-hidden="true" /> Sort descending
              </button>
            </div>
          </div>
          {column.originalName !== column.name && (
            <p className="mt-2 text-xs text-muted">Header in your file: “{column.originalName}”</p>
          )}
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Facts column={column} />
          </dl>
          {column.details.kind === "categorical" && column.details.topValues.length > 0 && (
            <div className="mt-4">
              <h4 className="text-xs font-semibold text-muted">Most frequent values</h4>
              <ul className="mt-2 space-y-1.5">
                {column.details.topValues.map((item) => (
                  <li key={item.value} className="flex items-center gap-3 text-sm">
                    <span className="w-40 shrink-0 truncate text-ink" title={item.value}>{item.value}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(item.percent, 100)}%` }} />
                    </span>
                    <span className="w-28 shrink-0 text-right text-muted">{formatNumber(item.count)} ({formatPercent(item.percent)})</span>
                  </li>
                ))}
              </ul>
              {column.details.otherCount > 0 && (
                <p className="mt-2 text-xs text-muted">Plus {formatNumber(column.details.otherCount)} values in other categories.</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
