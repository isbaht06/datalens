//the controller of Explorer UI state
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ColumnExplorer from "./ColumnExplorer";
import RecordsView from "./RecordsView";
import { DEFAULT_QUERY } from "./explorerQuery";
import { useColumnProfile } from "./useExplorerData";

//tabs config: records and columns
const TABS = [
  { id: "records", label: "Records" },
  { id: "columns", label: "Columns" },
];

// Data Explorer: the Records and Columns tabs. The selected tab lives in the URL (?tab=columns).
// Search, filters, sort, page and hidden columns live here, so switching tabs keeps them.
// `dataset` is the loaded dataset metadata (columns with their detected types).
export default function ExplorerPanel({ datasetId, dataset }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === searchParams.get("tab"))
    ? searchParams.get("tab")
    : "records";

  const [query, setQuery] = useState(DEFAULT_QUERY); //Search, filters, sorting and pagination
  const [hidden, setHidden] = useState(() => new Set()); //Set of columns hidden from the records table
  const [resetKey, setResetKey] = useState(0); // resets the search box when everything is cleared
  const [profileWanted, setProfileWanted] = useState(false); //Indicates whether detailed column profiling is needed
  const [filterRequest, setFilterRequest] = useState(null); // column the Columns tab wants filtered
  const profile = useColumnProfile(
    datasetId,
    profileWanted || tab === "columns",
  );

  const columns = dataset.columns;

  const goToTab = (next) =>
    setSearchParams(next === "records" ? {} : { tab: next }, { replace: true });
  // Any change to the search, filters or sort starts again at page 1.
  const update = useCallback(
    (patch) => setQuery((q) => ({ ...q, page: 1, ...patch })),
    [],
  );
  const setPage = useCallback((page) => setQuery((q) => ({ ...q, page })), []);
  const needProfile = useCallback(() => setProfileWanted(true), []);

  function clearAll() {
    setQuery((q) => ({ ...DEFAULT_QUERY, limit: q.limit }));
    setResetKey((n) => n + 1);
  }
  //hiding columns
  const toggleHidden = (index) =>
    setHidden((previous) => {
      const next = new Set(previous); //creates a copy of the previous hidden column set
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  // Distinct values of small categorical columns, for the filter dropdown (null until loaded).
  const filterValues = profile.data
    ? Object.fromEntries(
        profile.data.columns
          .filter((c) => c.filterValues)
          .map((c) => [c.index, c.filterValues]),
      )
    : null;

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Data Explorer sections"
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`explorer-tab-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls="explorer-tabpanel"
            onClick={() => {
              setFilterRequest(null); // a plain tab click never reopens the filter form
              goToTab(t.id);
            }}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
              t.id === tab
                ? "border-primary text-primary"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        id="explorer-tabpanel"
        role="tabpanel"
        aria-labelledby={`explorer-tab-${tab}`}
      >
        {tab === "records" ? (
          <RecordsView
            datasetId={datasetId}
            columns={columns}
            query={query}
            onQuery={update}
            onPage={setPage}
            onClearAll={clearAll}
            resetKey={resetKey}
            hidden={hidden}
            onToggleHidden={toggleHidden}
            onShowAllColumns={() => setHidden(new Set())}
            filterValues={filterValues}
            onNeedProfile={needProfile}
            initialFilterColumn={filterRequest}
          />
        ) : (
          <ColumnExplorer
            profile={profile}
            onFilter={(index) => {
              setFilterRequest(index);
              goToTab("records");
            }}
            onSort={(index, dir) => {
              update({ sortBy: index, sortDir: dir });
              setFilterRequest(null);
              goToTab("records");
            }}
          />
        )}
      </div>
    </div>
  );
}
