import { CheckCircle2, FileText, LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import { firstSupportedType } from "../charts/chartRules";
import ReportChartPicker from "./ReportChartPicker";
import { DEFAULT_SECTIONS, MAX_TITLE_CHARS, availableSections, buildReportBody, describeReportError, formatFileSize, keepAvailable, toggleSection, validateReportForm } from "./reportRules";
import { useGenerateReport } from "./useReports";

// "Generate report": title, sections, charts. States: idle, generating, success, error.
// Everything sent is what the user ticked; the server builds the PDF from the saved analysis.

export default function GenerateReportForm({ datasetId, columns, analysis, onGenerated, onDownload }) {
  const available = useMemo(() => {
    const sections = availableSections(analysis.results);
    // Charts need at least one chartable column.
    return sections.map((section) =>
      section.key === "charts" && !firstSupportedType(columns)
        ? { ...section, available: false, reason: "No column of this dataset can be charted." }
        : section,
    );
  }, [analysis.results, columns]);

  const [title, setTitle] = useState("");
  const [sections, setSections] = useState(() => keepAvailable([...DEFAULT_SECTIONS], available));
  const [charts, setCharts] = useState([]);
  const generation = useGenerateReport(datasetId);
  const busy = generation.status === "generating";

  const problems = validateReportForm({ title, sections, charts }, available);

  async function submit(event) {
    event.preventDefault();
    if (busy || problems.length > 0) return;
    const report = await generation.run(buildReportBody({ title, sections, charts }));
    if (report) onGenerated(report);
  }

  return (
    <Card aria-labelledby="generate-heading">
      <h2 id="generate-heading" className="text-base font-semibold text-ink">Generate a report</h2>
      <p className="mt-1 text-sm text-muted">
        Built from the saved analysis (version {analysis.version}) of this dataset. Choose what the PDF should contain.
      </p>

      <form onSubmit={submit} className="mt-5 space-y-6" noValidate>
        <label className="block">
          <span className="block text-sm font-semibold text-ink">Report title <span className="font-normal text-muted">(optional)</span></span>
          <input
            type="text"
            value={title}
            maxLength={MAX_TITLE_CHARS + 40}
            disabled={busy}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Default: Analysis report - file name"
            className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
          />
        </label>

        <fieldset disabled={busy} className="space-y-2">
          <legend className="text-sm font-semibold text-ink">Sections</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {available.map((section) => {
              const checked = sections.includes(section.key);
              return (
                <label
                  key={section.key}
                  className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${
                    section.available ? "cursor-pointer border-line hover:bg-app-bg" : "cursor-not-allowed border-line bg-app-bg opacity-60"
                  } ${checked ? "border-primary bg-primary-soft hover:bg-primary-soft" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!section.available}
                    onChange={() => setSections((current) => toggleSection(current, section.key))}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span>
                    <span className="block font-semibold text-ink">{section.label}</span>
                    <span className="block text-xs text-muted">{section.available ? section.description : section.reason}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {sections.includes("charts") && (
          <fieldset disabled={busy} className="space-y-3">
            <legend className="text-sm font-semibold text-ink">Charts</legend>
            <ReportChartPicker columns={columns} charts={charts} onChange={setCharts} disabled={busy} />
          </fieldset>
        )}

        {sections.includes("aiSummary") && (
          <p className="rounded-lg border border-warning/60 bg-warning/10 p-3 text-xs text-ink">
            The AI summary is written by Gemini from the saved analysis and is labelled as AI text in the PDF. Check it against the tables. Generating it can take up to half a minute.
          </p>
        )}

        {problems.length > 0 && (
          <ul aria-live="polite" className="list-disc space-y-1 pl-5 text-sm text-danger">
            {problems.map((problem) => <li key={problem}>{problem}</li>)}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" icon={FileText} loading={busy} disabled={problems.length > 0}>
            {busy ? "Generating PDF…" : "Generate report"}
          </Button>
        </div>
      </form>

      {busy && (
        <div role="status" className="mt-5 flex items-center gap-3 rounded-lg border border-line bg-app-bg p-4 text-sm text-muted">
          <LoaderCircle size={18} className="animate-spin text-primary" aria-hidden="true" />
          Building your PDF from the real data. Please keep this page open.
        </div>
      )}

      {generation.status === "success" && (
        <div role="status" className="mt-5 rounded-lg border border-success/40 bg-success/5 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CheckCircle2 size={18} className="text-success" aria-hidden="true" /> Report ready
          </p>
          <p className="mt-1 text-sm text-ink">
            “{generation.report.title}” · {generation.report.pageCount} page{generation.report.pageCount === 1 ? "" : "s"} · {formatFileSize(generation.report.sizeBytes)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button to={`/reports/${generation.report.reportId}`} size="sm">View report</Button>
            <Button variant="secondary" size="sm" onClick={() => onDownload(generation.report)}>Download PDF</Button>
            <Button variant="ghost" size="sm" onClick={generation.reset}>Generate another</Button>
          </div>
        </div>
      )}

      {generation.status === "error" && <GenerationError error={generation.error} datasetId={datasetId} onDismiss={generation.reset} />}
    </Card>
  );
}

function GenerationError({ error, datasetId, onDismiss }) {
  const info = describeReportError(error);
  return (
    <div role="alert" className="mt-5 rounded-lg border border-danger/30 bg-danger/5 p-4">
      <p className="text-sm font-semibold text-ink">{info.title}</p>
      <p className="mt-1 text-sm text-ink">{error?.message}</p>
      <p className="mt-1 text-xs text-muted">{info.hint}{error?.code ? ` (Error code: ${error.code})` : ""}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {info.action === "analysis" && <Button to={`/datasets/${encodeURIComponent(datasetId)}/analysis`} size="sm">Open Analysis</Button>}
        {info.action === "datasets" && <Button to="/datasets" size="sm">My Datasets</Button>}
        <Button variant="secondary" size="sm" onClick={onDismiss}>Dismiss</Button>
      </div>
    </div>
  );
}
