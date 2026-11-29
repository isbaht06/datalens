import ColumnTypeBadge from "./ColumnTypeBadge";
import { countByType, getTypeInfo } from "./columnTypes";
import { columnNote, looksLikeNumericHeaders } from "./datasetProfile";
import { cardClass } from "./styles";

// Column names, the type the server detected for each column, and notes about renamed headers.
export default function ColumnProfile({ columns }) {
  const summary = countByType(columns);

  return (
    <section className={cardClass} aria-labelledby="profile-heading">
      <h2 id="profile-heading" className="text-base font-semibold text-ink">
        Column profile
      </h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        {columns.length.toLocaleString()} columns:{" "}
        {summary
          .map((item) => `${item.count} ${item.label.toLowerCase()}`)
          .join(", ")}
        . Types are detected from every row of the file.
      </p>

      {looksLikeNumericHeaders(columns) && (
        <div
          role="note"
          className="mb-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-ink"
        >
          The first row of this file contains only small whole numbers, so they
          were used as the column names. If the file has no header row, add one
          and upload it again.
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">
            Columns of this dataset with their detected types
          </caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="py-2 pr-4 font-medium">
                #
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Column name
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Type
              </th>
              <th scope="col" className="py-2 font-medium">
                Note
              </th>
            </tr>
          </thead>
          <tbody>
            {columns.map((column) => (
              <tr
                key={column.index}
                className="border-b border-line last:border-0"
              >
                <td className="py-2 pr-4 text-muted">{column.index + 1}</td>
                <td className="py-2 pr-4 font-medium text-ink">
                  {column.name}
                </td>
                <td className="py-2 pr-4">
                  <ColumnTypeBadge type={column.type} />
                </td>
                <td className="py-2 text-xs text-muted">
                  {columnNote(column)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-muted">
        {summary.map((item) => {
          const type = item.type === "unknown" ? null : item.type;
          return (
            <li key={item.type} className="flex flex-wrap items-center gap-2">
              <ColumnTypeBadge type={type} />
              <span>{getTypeInfo(type).description}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
