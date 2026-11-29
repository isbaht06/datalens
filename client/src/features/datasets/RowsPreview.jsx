import { useState } from "react";
import { isMissingCell } from "./datasetProfile";
import PaginationBar from "./PaginationBar";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "./pagination";
import { ErrorPanel, LoadingPanel } from "./StatePanels";
import { cardClass } from "./styles";
import { useDatasetRows } from "./useDatasetData";

// A paginated table of the dataset's REAL rows (GET /api/datasets/:id/rows), read by the
// server from the stored original file. Changing the page or the page size loads a new page.
export default function RowsPreview({ datasetId, columns }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_PAGE_SIZE);
  const rows = useDatasetRows(datasetId, page, limit);

  const data = rows.data;
  // True while the page on screen is not the page the user asked for.
  const waiting =
    rows.status === "loading" ||
    (data !== null && (data.page !== page || data.limit !== limit));

  function changeLimit(nextLimit) {
    setLimit(nextLimit);
    setPage(1); // a different page size changes which rows each page holds
  }

  return (
    <section
      className={cardClass}
      aria-labelledby="rows-heading"
      aria-busy={waiting}
    >
      <h2 id="rows-heading" className="text-base font-semibold text-ink">
        Data preview
      </h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        Real rows from your uploaded file. Empty cells are highlighted.
      </p>

      {rows.status === "error" && (
        <ErrorPanel
          title="Could not load the rows"
          error={rows.error}
          onRetry={rows.reload}
        />
      )}
      {rows.status !== "error" && data === null && (
        <LoadingPanel label="Loading rows…" />
      )}

      {rows.status !== "error" && data !== null && (
        <>
          <div className={`overflow-x-auto ${waiting ? "opacity-60" : ""}`}>
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Rows of this dataset</caption>
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    #
                  </th>
                  {columns.map((column) => (
                    <th
                      key={column.index}
                      scope="col"
                      className="whitespace-nowrap py-2 pr-4 font-medium"
                    >
                      {column.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className="border-b border-line last:border-0"
                  >
                    <td className="py-2 pr-4 text-muted">
                      {row.rowNumber.toLocaleString()}
                    </td>
                    {columns.map((column) => {
                      const value = row.values[column.index];
                      return isMissingCell(value) ? (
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
          <PaginationBar
            page={page}
            totalPages={data.totalPages}
            limit={limit}
            totalItems={data.totalRows}
            noun="rows"
            pageSizes={PAGE_SIZES}
            onPageChange={setPage}
            onLimitChange={changeLimit}
            disabled={waiting}
          />
        </>
      )}
    </section>
  );
}
