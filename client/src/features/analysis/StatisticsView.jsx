import ColumnTypeBadge from "../datasets/ColumnTypeBadge";
import { cardClass } from "../datasets/styles";
import {
  formatDays,
  formatNumber,
  formatPercent,
  groupColumns,
  missingTotals,
} from "./analysisFormat";

// Renders results.statistics (FR-04): summary cards, then one table per kind of column.
// Everything shown comes from the API result; nothing is calculated or invented here.

const TH = "py-2 pr-4 font-medium whitespace-nowrap";
const TD = "py-2 pr-4 whitespace-nowrap";
const NAME_TD = "py-2 pr-4 font-medium text-ink max-w-56 truncate";

function SummaryCard({ label, value, hint }) {
  return (
    <div className={cardClass}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Section({ id, title, note, children }) {
  return (
    <section className={cardClass} aria-labelledby={id}>
      <h2 id={id} className="text-base font-semibold text-ink">
        {title}
      </h2>
      {note && <p className="mb-3 mt-1 text-xs text-muted">{note}</p>}
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

const HEAD_ROW = "border-b border-line text-xs text-muted";
const BODY_ROW = "border-b border-line last:border-0";

function Valid({ column }) {
  return (
    <>
      <td className={TD}>{formatNumber(column.validCount)}</td>
      <td className={TD}>
        {formatNumber(column.missingCount)}{" "}
        <span className="text-xs text-muted">({formatPercent(column.missingPercent)})</span>
      </td>
    </>
  );
}

function NumericTable({ columns }) {
  return (
    <Section
      id="numeric-stats"
      title="Numeric columns"
      note="Sample standard deviation (n − 1). Quartiles use linear interpolation. Missing cells are excluded."
    >
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Statistics of numeric columns</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {["Column", "Valid", "Missing", "Min", "Q1", "Median", "Q3", "Max", "Mean", "Std dev"].map((h) => (
              <th key={h} scope="col" className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => {
            const d = column.details;
            return (
              <tr key={column.index} className={BODY_ROW}>
                <th scope="row" className={NAME_TD} title={column.name}>{column.name}</th>
                <Valid column={column} />
                <td className={TD}>{formatNumber(d.min)}</td>
                <td className={TD}>{formatNumber(d.q1)}</td>
                <td className={TD}>{formatNumber(d.median)}</td>
                <td className={TD}>{formatNumber(d.q3)}</td>
                <td className={TD}>{formatNumber(d.max)}</td>
                <td className={TD}>{formatNumber(d.mean)}</td>
                <td className={TD}>{formatNumber(d.stdDev)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

function CategoricalTable({ columns }) {
  return (
    <Section
      id="categorical-stats"
      title="Categorical columns"
      note="Most frequent values (up to 10). Counting is case-sensitive; spaces around values are ignored."
    >
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Statistics of categorical columns</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {["Column", "Valid", "Missing", "Distinct", "Top values"].map((h) => (
              <th key={h} scope="col" className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => {
            const d = column.details;
            return (
              <tr key={column.index} className={`${BODY_ROW} align-top`}>
                <th scope="row" className={NAME_TD} title={column.name}>{column.name}</th>
                <Valid column={column} />
                <td className={TD}>{formatNumber(d.distinctCount)}</td>
                <td className="py-2 text-ink">
                  <ul className="flex flex-wrap gap-1.5">
                    {d.topValues.map((item) => (
                      <li
                        key={item.value}
                        className="rounded-full border border-line bg-app-bg px-2.5 py-0.5 text-xs"
                      >
                        <span className="wrap-anywhere">{item.value}</span>:{" "}
                        <strong>{formatNumber(item.count)}</strong>{" "}
                        <span className="text-muted">({formatPercent(item.percent)})</span>
                      </li>
                    ))}
                    {d.otherCount > 0 && (
                      <li className="px-1 py-0.5 text-xs text-muted">
                        + {formatNumber(d.otherCount)} in other values
                      </li>
                    )}
                  </ul>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

function DateTable({ columns }) {
  return (
    <Section id="date-stats" title="Date columns" note="Earliest and latest are shown exactly as written in the file.">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Statistics of date columns</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {["Column", "Valid", "Missing", "Earliest", "Latest", "Span", "Distinct"].map((h) => (
              <th key={h} scope="col" className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.index} className={BODY_ROW}>
              <th scope="row" className={NAME_TD} title={column.name}>{column.name}</th>
              <Valid column={column} />
              <td className={TD}>{column.details.earliest}</td>
              <td className={TD}>{column.details.latest}</td>
              <td className={TD}>{formatDays(column.details.spanDays)}</td>
              <td className={TD}>{formatNumber(column.details.distinctCount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function BooleanTable({ columns }) {
  return (
    <Section id="boolean-stats" title="Boolean columns">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Statistics of boolean columns</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {["Column", "Valid", "Missing", "True", "False"].map((h) => (
              <th key={h} scope="col" className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.index} className={BODY_ROW}>
              <th scope="row" className={NAME_TD} title={column.name}>{column.name}</th>
              <Valid column={column} />
              <td className={TD}>{formatNumber(column.details.trueCount)}</td>
              <td className={TD}>{formatNumber(column.details.falseCount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function IdentifierTable({ columns }) {
  return (
    <Section
      id="identifier-stats"
      title="Identifier columns"
      note="Ids, codes and similar labels are not measures, so no mean or quartiles are calculated."
    >
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Statistics of identifier columns</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {["Column", "Valid", "Missing", "Distinct", "All unique?"].map((h) => (
              <th key={h} scope="col" className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.index} className={BODY_ROW}>
              <th scope="row" className={NAME_TD} title={column.name}>{column.name}</th>
              <Valid column={column} />
              <td className={TD}>{formatNumber(column.details.distinctCount)}</td>
              <td className={TD}>{column.details.isUnique ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function EmptyColumns({ columns }) {
  return (
    <Section id="empty-stats" title="Columns without values" note="Every cell in these columns is missing, so there is nothing to summarize.">
      <ul className="flex flex-wrap gap-2 text-sm">
        {columns.map((column) => (
          <li key={column.index} className="flex items-center gap-2 rounded-lg border border-line bg-app-bg px-3 py-1.5">
            <span className="font-medium text-ink wrap-anywhere">{column.name}</span>
            <ColumnTypeBadge type={column.type} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

export default function StatisticsView({ statistics }) {
  const { rowCount, columnCount, columns } = statistics;
  const totals = missingTotals(columns, rowCount);
  const numeric = groupColumns(columns, "numeric");
  const categorical = groupColumns(columns, "categorical");
  const dates = groupColumns(columns, "date");
  const booleans = groupColumns(columns, "boolean");
  const identifiers = groupColumns(columns, "identifier");
  const empty = groupColumns(columns, "empty");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard label="Rows" value={formatNumber(rowCount)} />
        <SummaryCard label="Columns" value={formatNumber(columnCount)} />
        <SummaryCard
          label="Numeric columns"
          value={formatNumber(numeric.length)}
          hint={`${formatNumber(categorical.length + dates.length + booleans.length + identifiers.length + empty.length)} other`}
        />
        <SummaryCard
          label="Missing cells"
          value={formatNumber(totals.missing)}
          hint={`${formatPercent(totals.percent)} of ${formatNumber(totals.cells)} cells`}
        />
      </div>

      {numeric.length > 0 && <NumericTable columns={numeric} />}
      {categorical.length > 0 && <CategoricalTable columns={categorical} />}
      {dates.length > 0 && <DateTable columns={dates} />}
      {booleans.length > 0 && <BooleanTable columns={booleans} />}
      {identifiers.length > 0 && <IdentifierTable columns={identifiers} />}
      {empty.length > 0 && <EmptyColumns columns={empty} />}

      {numeric.length === 0 && (
        <p role="note" className="rounded-lg border border-line bg-primary-soft px-4 py-3 text-sm text-ink">
          This dataset has no numeric columns, so there are no numeric statistics to show.
        </p>
      )}
    </div>
  );
}
