import { Download, Eye, FileText, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import ReportStatusBadge from "./ReportStatusBadge";
import { formatFileSize, formatReportDate, sectionLabels } from "./reportRules";

// The report history. Every row is a real stored report: open it, or download its PDF.
export default function ReportList({
  reports,
  showDataset = false,
  onDownload,
  downloadingId,
  onDelete,
}) {
  if (reports.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="No reports yet"
        description="Reports you generate for this dataset are kept here, and stay available after the server restarts."
      />
    );
  }
  return (
    <ul aria-label="Reports" className="divide-y divide-line">
      {reports.map((report) => (
        <li
          key={report.reportId}
          className="flex flex-wrap items-center justify-between gap-3 py-4"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/reports/${report.reportId}`}
                className="wrap-anywhere text-sm font-semibold text-ink hover:text-primary"
              >
                {report.title}
              </Link>
              <ReportStatusBadge status={report.status} />
            </div>
            <p className="mt-1 text-xs text-muted">
              {formatReportDate(report.createdAt)}
              {showDataset && <> · {report.datasetName}</>}
              {report.status === "generated" && (
                <>
                  {" "}
                  · {report.pageCount} page{report.pageCount === 1 ? "" : "s"} ·{" "}
                  {formatFileSize(report.sizeBytes)}
                </>
              )}
              {" · analysis v"}
              {report.analysisVersion}
            </p>
            <p className="mt-1 text-xs text-muted">
              {sectionLabels(report.sections).join(", ")}
              {report.chartCount > 0 &&
                ` (${report.chartCount} chart${report.chartCount === 1 ? "" : "s"})`}
            </p>
            {report.status === "failed" && report.errorMessage && (
              <p className="mt-1 text-xs text-danger">{report.errorMessage}</p>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              to={`/reports/${report.reportId}`}
              variant="secondary"
              size="sm"
              icon={Eye}
            >
              View
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
              disabled={report.status !== "generated"}
              loading={downloadingId === report.reportId}
              onClick={() => onDownload(report)}
              aria-label={`Download PDF: ${report.title}`}
            >
              Download
            </Button>
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              onClick={() => onDelete(report)}
              aria-label={`Delete report: ${report.title}`}
            >
              Delete
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
