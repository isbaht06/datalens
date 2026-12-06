import { FileText } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel, LoadingPanel } from "../features/datasets/StatePanels";
import DeleteReportDialog from "../features/reports/DeleteReportDialog";
import PdfViewer from "../features/reports/PdfViewer";
import ReportDetails from "../features/reports/ReportDetails";
import { useDeleteReport } from "../features/reports/useDeleteReport";
import { useReportDownload } from "../features/reports/useReportDownload";
import { useReport } from "../features/reports/useReports";

// Route: /reports/:id   (FR-09). Details of one stored report and its real PDF.
export default function ReportDetailPage() {
  const { id } = useParams();
  // key: opening another report always starts with fresh state
  return <ReportScreen key={id} id={id} />;
}

function ReportScreen({ id }) {
  const report = useReport(id);
  const downloads = useReportDownload();
  const navigate = useNavigate();
  const remove = useDeleteReport(() => navigate("/reports")); // back to the history, which no longer lists it
  const gone = report.status === "error" && (report.error?.code === "REPORT_NOT_FOUND" || report.error?.code === "INVALID_REPORT_ID");

  return (
    <>
      <PageHeader
        title="Report Details"
        description={report.data ? <span className="wrap-anywhere">{report.data.title}</span> : undefined}
        backTo={{ to: "/reports", label: "Back to Reports" }}
      />

      {report.status === "loading" && <LoadingPanel label="Loading the report…" />}

      {gone && (
        <Card>
          <EmptyState
            icon={FileText}
            title="Report not found"
            description="This report does not exist. It may have been deleted, or the link is not valid."
            action={<Button to="/reports" variant="secondary">All reports</Button>}
          />
        </Card>
      )}

      {report.status === "error" && !gone && <ErrorPanel title="Could not load this report" error={report.error} onRetry={report.reload} />}

      {report.status === "success" && (
        <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <ReportDetails
            report={report.data}
            onDownload={downloads.download}
            downloading={downloads.busyId === report.data.reportId}
            downloadError={downloads.error}
            onDelete={remove.ask}
          />
          <Card aria-label="PDF preview">
            {report.data.status === "generated" ? (
              <PdfViewer reportId={report.data.reportId} fileName={report.data.fileName} title={report.data.title} />
            ) : (
              <EmptyState
                icon={FileText}
                title={report.data.status === "failed" ? "No PDF was produced" : "The PDF is not ready"}
                description={report.data.status === "failed" ? (report.data.errorMessage ?? "Generating this report failed.") : "This report is still being generated."}
                action={<Button to="/reports" variant="secondary">Back to Reports</Button>}
              />
            )}
          </Card>
        </div>
      )}
      <DeleteReportDialog flow={remove} />
    </>
  );
}
