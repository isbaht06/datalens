import { useState } from "react";
import { Link } from "react-router-dom";
import { Database, Trash2, Upload } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import DeleteDatasetDialog from "../features/datasets/DeleteDatasetDialog";
import PaginationBar from "../features/datasets/PaginationBar";
import { ErrorPanel, LoadingPanel } from "../features/datasets/StatePanels";
import {
  formatUploadDateTime,
  nameKey,
  repeatedNameKeys,
  shortDatasetId,
} from "../features/datasets/datasetIdentity";
import { cardClass, smallLinkButton } from "../features/datasets/styles";
import { useDatasetList } from "../features/datasets/useDatasetData";
import { useDeleteDataset } from "../features/datasets/useDeleteDataset";
import { formatBytes } from "../features/upload/uploadValidation";
import { getActiveDatasetId } from "../utils/activeDataset";

const PAGE_SIZE = 10;

// Route: /datasets   (the real dataset history from MongoDB, newest first)
export default function DatasetsPage() {
  const [page, setPage] = useState(1);
  const list = useDatasetList(page, PAGE_SIZE);
  const [activeId] = useState(getActiveDatasetId); // read once when the page opens
  const [notice, setNotice] = useState(null);
  const remove = useDeleteDataset((dataset) => {
    setNotice(`Deleted ${dataset.originalName} and its related data.`);
    // Deleting the last dataset of a later page would leave an empty page: step back one page.
    if (list.data?.datasets.length === 1 && page > 1) setPage(page - 1);
    list.reload();
  });

  const data = list.data;
  // File names that appear more than once on this page get a short id to tell them apart.
  const repeated = repeatedNameKeys(data?.datasets ?? []);
  const waiting =
    list.status === "loading" || (data !== null && data.page !== page);

  return (
    <>
      <PageHeader
        title="My Datasets"
        description="Manage and explore your uploaded datasets."
      />

      {notice && (
        <p
          role="status"
          className="mb-4 rounded-lg bg-success/10 px-4 py-2 text-sm text-ink"
        >
          {notice}
        </p>
      )}

      {list.status === "error" && (
        <ErrorPanel
          title="Could not load your datasets"
          error={list.error}
          onRetry={list.reload}
        />
      )}
      {list.status !== "error" && data === null && (
        <LoadingPanel label="Loading datasets…" />
      )}

      {list.status !== "error" && data !== null && data.totalDatasets === 0 && (
        <Card>
          <EmptyState
            icon={Database}
            title="No datasets yet"
            description="Upload a CSV or Excel file and it will be saved here, ready to open again."
            action={
              <Button to="/upload" icon={Upload}>
                Upload Dataset
              </Button>
            }
          />
        </Card>
      )}

      {list.status !== "error" && data !== null && data.totalDatasets > 0 && (
        <section className={cardClass} aria-busy={waiting}>
          <h2 className="mb-3 text-base font-semibold text-ink">
            Your datasets
          </h2>

          {data.datasets.length === 0 ? (
            <div className="space-y-3 py-6 text-sm text-ink">
              <p>There are no datasets on this page any more.</p>
              <button
                type="button"
                className={smallLinkButton}
                onClick={() => setPage(1)}
              >
                Go to the first page
              </button>
            </div>
          ) : (
            <div className={`overflow-x-auto ${waiting ? "opacity-60" : ""}`}>
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Your uploaded datasets, newest first
                </caption>
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Name
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Type
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Rows
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Columns
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Size
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Uploaded
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.datasets.map((dataset) => {
                    const to = `/datasets/${encodeURIComponent(dataset.datasetId)}`;
                    return (
                      <tr
                        key={dataset.datasetId}
                        className="border-b border-line last:border-0"
                      >
                        <td className="py-3 pr-4">
                          <Link
                            to={to}
                            className="font-medium text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            {dataset.originalName}
                          </Link>
                          {repeated.has(nameKey(dataset)) && (
                            <span
                              className="ml-2 text-xs text-muted"
                              title={`Dataset id: ${dataset.datasetId}`}
                            >
                              ID …{shortDatasetId(dataset.datasetId)}
                            </span>
                          )}
                          {dataset.datasetId === activeId && (
                            <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
                              Selected
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-ink">
                          {dataset.fileType.toUpperCase()}
                          {dataset.sheetName ? ` · ${dataset.sheetName}` : ""}
                        </td>
                        <td className="py-3 pr-4 text-ink">
                          {dataset.rowCount.toLocaleString()}
                        </td>
                        <td className="py-3 pr-4 text-ink">
                          {dataset.columnCount.toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-ink">
                          {formatBytes(dataset.sizeBytes)}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-ink">
                          {formatUploadDateTime(dataset.createdAt)}
                        </td>
                        <td className="whitespace-nowrap py-3 text-right">
                          <Link to={to} className={smallLinkButton}>
                            Open
                          </Link>
                          <button
                            type="button"
                            onClick={() => remove.ask(dataset)}
                            aria-label={`Delete dataset: ${dataset.originalName}`}
                            className={`${smallLinkButton} ml-2 inline-flex items-center gap-1 text-danger hover:border-red-200 hover:bg-red-50 hover:text-red-600`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar
            page={page}
            totalPages={data.totalPages}
            limit={PAGE_SIZE}
            totalItems={data.totalDatasets}
            noun="datasets"
            onPageChange={setPage}
            disabled={waiting}
          />
        </section>
      )}

      <DeleteDatasetDialog flow={remove} />
    </>
  );
}
