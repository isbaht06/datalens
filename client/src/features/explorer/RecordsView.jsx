import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Filter,
  SearchX,
  X,
} from "lucide-react";
import EmptyState from "../../components/ui/EmptyState";
import PaginationBar from "../datasets/PaginationBar";
import { PAGE_SIZES } from "../datasets/pagination";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import { cardClass, smallLinkButton } from "../datasets/styles";
import { getTypeInfo } from "../datasets/columnTypes";
import ColumnMenu from "./ColumnMenu";
import FilterEditor from "./FilterEditor";
import RowDetailDrawer from "./RowDetailDrawer";
import SearchBox from "./SearchBox";
import {
  buildRowsParams,
  canAddFilter,
  describeCell,
  describeFilter,
  hasActiveQuery,
  isNarrowed,
  nextSort,
  removeFilter,
  truncate,
  upsertFilter,
  MAX_FILTERS,
} from "./explorerQuery";
import { useExplorerRows } from "./useExplorerData";

// The "Records" tab: every row of the dataset, searched, filtered, sorted and paged by the
// SERVER over the whole stored file. All state lives in ExplorerPanel (so it survives tab
// switches); this component draws it and turns clicks into changes.
export default function RecordsView({
  datasetId,
  columns,
  query,
  onQuery,
  onPage,
  onClearAll,
  resetKey,
  hidden,
  onToggleHidden,
  onShowAllColumns,
  filterValues,
  onNeedProfile,
  initialFilterColumn,
}) {
  const params = useMemo(() => buildRowsParams(query), [query]); //remembers a calculated value until its dependencies change.
  const rows = useExplorerRows(datasetId, params);
  const [editor, setEditor] = useState(
    initialFilterColumn === null ? null : { column: initialFilterColumn },
  );
  const [selectedRow, setSelectedRow] = useState(null); // row number shown in the drawer

  const data = rows.data;
  const visibleColumns = columns.filter((column) => !hidden.has(column.index));
  const columnName = (index) => columns.find((c) => c.index === index)?.name;
  const narrowed = isNarrowed(query);
  const queryRejected =
    rows.status === "error" && rows.error?.code === "INVALID_EXPLORER_QUERY";

  const selectedIndex =
    data && selectedRow !== null
      ? data.rows.findIndex((r) => r.rowNumber === selectedRow)
      : -1;
  const selected = selectedIndex >= 0 ? data.rows[selectedIndex] : null;

  function openEditor() {
    onNeedProfile(); // filter dropdowns use the real distinct values from /columns
    setEditor({ column: null });
  }

  return (
    <section
      className={cardClass}
      aria-labelledby="records-heading"
      aria-busy={rows.waiting}
    >
      <h2 id="records-heading" className="text-base font-semibold text-ink">
        Records
      </h2>
      <p className="mb-4 mt-1 text-xs text-muted">
        Search, filter and sort run on all rows of your file, not only the rows
        on this page. Empty and placeholder cells (such as NA) are highlighted.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox
          key={resetKey}
          committed={query.search}
          onCommit={(text) => onQuery({ search: text })}
          columns={columns}
          searchColumn={query.searchColumn}
          onSearchColumn={(index) => onQuery({ searchColumn: index })}
        />
        <button
          type="button"
          onClick={openEditor}
          disabled={editor !== null || !canAddFilter(query.filters, -1)}
          title={
            canAddFilter(query.filters, -1)
              ? undefined
              : `At most ${MAX_FILTERS} filters`
          }
          className={`${smallLinkButton} inline-flex items-center gap-2 py-2 disabled:cursor-not-allowed disabled:opacity-50`}
        >
          <Filter size={16} aria-hidden="true" /> Add filter
        </button>
        <ColumnMenu
          columns={columns}
          hidden={hidden}
          onToggle={onToggleHidden}
          onShowAll={onShowAllColumns}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={query.hasMissing}
            onChange={(e) => onQuery({ hasMissing: e.target.checked })}
            className="h-4 w-4 accent-primary"
          />
          Only rows with missing values
        </label>
        {query.filters.map((filter) => (
          <span
            key={filter.column}
            className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary-soft py-1 pl-3 pr-1 text-sm text-ink"
          >
            <span className="wrap-anywhere">
              {describeFilter(filter, columnName(filter.column))}
            </span>
            <button
              type="button"
              aria-label={`Remove filter: ${describeFilter(filter, columnName(filter.column))}`}
              onClick={() =>
                onQuery({ filters: removeFilter(query.filters, filter.column) })
              }
              className="rounded-full p-1 text-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </span>
        ))}
        {hasActiveQuery(query) && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-sm font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Clear search, filters and sort
          </button>
        )}
      </div>

      {editor !== null && (
        <div className="mt-4">
          <FilterEditor
            columns={columns}
            initialColumn={editor.column ?? columns[0].index}
            existing={query.filters}
            filterValues={filterValues}
            onApply={(filter) => {
              onQuery({ filters: upsertFilter(query.filters, filter) });
              setEditor(null);
            }}
            onCancel={() => setEditor(null)}
          />
        </div>
      )}

      <div className="mt-4">
        {queryRejected && (
          <>
            <ErrorPanel
              title="This search or filter cannot be used"
              error={rows.error}
            />
            <button
              type="button"
              onClick={onClearAll}
              className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Clear search, filters and sort
            </button>
          </>
        )}
        {rows.status === "error" && !queryRejected && (
          <ErrorPanel
            title="Could not load the rows"
            error={rows.error}
            onRetry={rows.reload}
          />
        )}
        {rows.status !== "error" && data === null && (
          <LoadingPanel label="Loading rows…" />
        )}

        {rows.status !== "error" && data !== null && data.totalRows === 0 && (
          <EmptyState
            icon={SearchX}
            title={narrowed ? "No rows match" : "This dataset has no rows"}
            description={
              narrowed
                ? "Try a different search or remove a filter. The dataset itself is unchanged."
                : "There is nothing to show."
            }
            action={
              narrowed ? (
                <button
                  type="button"
                  onClick={onClearAll}
                  className={smallLinkButton}
                >
                  Clear search and filters
                </button>
              ) : undefined
            }
          />
        )}

        {rows.status !== "error" && data !== null && data.totalRows > 0 && (
          <>
            {narrowed && (
              <p className="mb-2 text-sm text-ink" aria-live="polite">
                {data.totalRows.toLocaleString("en-US")} of{" "}
                {data.totalDatasetRows.toLocaleString("en-US")} rows match.
              </p>
            )}
            <div
              className={`overflow-x-auto ${rows.waiting ? "opacity-60" : ""}`}
            >
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Rows of this dataset</caption>
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Row
                    </th>
                    {visibleColumns.map((column) => {
                      const sorted = query.sortBy === column.index;
                      const Icon = !sorted
                        ? ArrowUpDown
                        : query.sortDir === "asc"
                          ? ArrowUp
                          : ArrowDown;
                      return (
                        <th
                          key={column.index}
                          scope="col"
                          aria-sort={
                            !sorted
                              ? "none"
                              : query.sortDir === "asc"
                                ? "ascending"
                                : "descending"
                          }
                          className="whitespace-nowrap py-2 pr-4 font-medium"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onQuery(nextSort(query, column.index))
                            }
                            title={`Sort by ${column.name}`}
                            className={`inline-flex items-center gap-1.5 rounded text-left font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${sorted ? "text-primary" : "text-ink"}`}
                          >
                            {column.name}
                            <Icon size={14} aria-hidden="true" />
                          </button>
                          <span className="block text-[11px] font-normal text-muted">
                            {getTypeInfo(column.type).label}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => {
                    const missing = new Set(row.missing);
                    return (
                      <tr
                        key={row.rowNumber}
                        className="border-b border-line last:border-0"
                      >
                        <td className="py-2 pr-4">
                          <button
                            type="button"
                            onClick={() => setSelectedRow(row.rowNumber)}
                            aria-label={`View details of row ${row.rowNumber}`}
                            className="rounded px-1 font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            {row.rowNumber.toLocaleString("en-US")}
                          </button>
                        </td>
                        {visibleColumns.map((column) => {
                          const cell = describeCell(
                            row.values[column.index],
                            missing.has(column.index),
                          );
                          if (cell.kind === "value") {
                            return (
                              <td
                                key={column.index}
                                title={
                                  cell.full.length > 60 ? cell.full : undefined
                                }
                                className="whitespace-nowrap py-2 pr-4 text-ink"
                              >
                                {truncate(cell.text)}
                              </td>
                            );
                          }
                          return (
                            <td
                              key={column.index}
                              title={
                                cell.kind === "placeholder"
                                  ? "Treated as a missing value"
                                  : "Empty cell"
                              }
                              className="whitespace-nowrap bg-warning/10 py-2 pr-4 text-muted"
                            >
                              {cell.text}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={query.page}
              totalPages={data.totalPages}
              limit={query.limit}
              totalItems={data.totalRows}
              noun={narrowed ? "matching rows" : "rows"}
              pageSizes={PAGE_SIZES}
              onPageChange={onPage}
              onLimitChange={(limit) => onQuery({ limit })}
              disabled={rows.waiting}
            />
          </>
        )}
      </div>

      {selected && (
        <RowDetailDrawer
          row={selected}
          columns={columns}
          onClose={() => setSelectedRow(null)}
          onPrevious={
            selectedIndex > 0
              ? () => setSelectedRow(data.rows[selectedIndex - 1].rowNumber)
              : null
          }
          onNext={
            selectedIndex < data.rows.length - 1
              ? () => setSelectedRow(data.rows[selectedIndex + 1].rowNumber)
              : null
          }
        />
      )}
    </section>
  );
}
