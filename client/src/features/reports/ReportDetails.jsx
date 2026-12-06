import { Download, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import { useDataset } from "../datasets/useDatasetData";
import ReportStatusBadge from "./ReportStatusBadge";
import {
  describeChart,
  formatFileSize,
  formatReportDate,
  sectionLabels,
} from "./reportRules";

// The metadata card of one report (Report Details): where it came from, what it contains.
export default function ReportDetails({
  report,
  onDownload,
  downloading,
  downloadError,
  onDelete,
}) {
  // Column names make the chart list readable; without them (dataset deleted) the list says "column 3".
  const dataset = useDataset(report.datasetId);
  const columns = dataset.status === "success" ? dataset.data.columns : null;
  const ready = report.status === "generated";

  const rows = [
    [
      "Dataset",
      dataset.status === "error" ? (
        report.datasetName
      ) : (
        <Link
          to={`/datasets/${report.datasetId}`}
          className="text-primary hover:underline"
        >
          {report.datasetName}
        </Link>
      ),
    ],
    ["Worksheet", report.sheetName ?? "-"],
    [
      "Analysis",
      <>
        Version {report.analysisVersion}
        {dataset.status === "success" && (
          <>
            {" "}
            ·{" "}
            <Link
              to={`/datasets/${report.datasetId}/analysis`}
              className="text-primary hover:underline"
            >
              open analysis
            </Link>
          </>
        )}
      </>,
    ],
    ["Created", formatReportDate(report.createdAt)],
    ...(ready
      ? [
          ["Pages", String(report.pageCount)],
          ["File size", formatFileSize(report.sizeBytes)],
        ]
      : []),
  ];

  return (
    <Card aria-labelledby="report-title">
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="report-title"
          className="wrap-anywhere text-base font-semibold text-ink"
        >
          {report.title}
        </h2>
        <ReportStatusBadge status={report.status} />
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className="wrap-anywhere text-right text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-5 text-sm font-semibold text-ink">Included sections</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {sectionLabels(report.sections).map((label) => (
          <li
            key={label}
            className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary"
          >
            {label}
          </li>
        ))}
      </ul>

      {report.charts.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold text-ink">Charts</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">
            {report.charts.map((chart) => (
              <li key={JSON.stringify(chart)}>
                {describeChart(chart, columns)}
              </li>
            ))}
          </ul>
        </>
      )}

      {report.sections.includes("aiSummary") && (
        <p className="mt-5 text-xs text-muted">
          This report contains an AI-written summary, labelled as such in the
          PDF.
        </p>
      )}

      {report.status === "failed" && (
        <p role="alert" className="mt-5 text-sm text-danger">
          {report.errorMessage ?? "This report could not be generated."}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {ready && (
          <Button
            icon={Download}
            loading={downloading}
            onClick={() => onDownload(report)}
          >
            Download PDF
          </Button>
        )}
        <Button variant="danger" icon={Trash2} onClick={() => onDelete(report)}>
          Delete report
        </Button>
      </div>
      {downloadError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {downloadError.message}
        </p>
      )}
    </Card>
  );
}
