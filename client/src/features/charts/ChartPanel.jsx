import { Download } from "lucide-react";
import { useRef, useState } from "react";
import Button from "../../components/ui/Button";
import ChartCanvas from "./ChartCanvas";
import { CHART_COLORS, chartFacts, chartFileName, chartSubtitle, legendItems } from "./chartFormat";
import { exportChartPng } from "./exportChartPng";

// One finished chart: title, the chart itself, an HTML legend, short facts and a "Download PNG"
// button. The same title, subtitle and legend entries are drawn into the PNG, so the file shows
// what is on screen. A failed export is shown next to the button (never silent).
export default function ChartPanel({ chart, datasetLabel }) {
  const wrapperRef = useRef(null);
  const [exportState, setExportState] = useState({ status: "idle", message: "" });
  const legend = legendItems(chart);
  const subtitle = chartSubtitle(chart, datasetLabel);

  async function download() {
    setExportState({ status: "working", message: "" });
    try {
      const svgElement = wrapperRef.current?.querySelector("svg.recharts-surface") ?? null;
      const saved = await exportChartPng({
        svgElement,
        title: chart.title,
        subtitle,
        legend,
        footer: `DataLens · ${new Date().toISOString().slice(0, 10)}`,
        fileName: chartFileName(chart.title),
      });
      setExportState({ status: "done", message: `Saved ${saved.fileName}` });
    } catch (error) {
      setExportState({ status: "error", message: error?.message || "The chart could not be saved." });
    }
  }

  return (
    <figure className="m-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink">{chart.title}</h3>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        <Button variant="secondary" size="sm" icon={Download} loading={exportState.status === "working"} onClick={download}>
          Download PNG
        </Button>
      </div>

      <div ref={wrapperRef} className="mt-4">
        <ChartCanvas chart={chart} />
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink" aria-label="Legend">
        {legend.map((item, index) => (
          <li key={`${item.label}-${index}`} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: item.color || CHART_COLORS[0] }} aria-hidden="true" />
            {item.label}
          </li>
        ))}
      </ul>

      <div role="status" aria-live="polite" className="mt-2 min-h-5 text-xs">
        {exportState.status === "done" && <span className="text-success">{exportState.message}</span>}
        {exportState.status === "error" && (
          <span className="text-danger" role="alert">
            Could not save the PNG: {exportState.message}
          </span>
        )}
      </div>

      <figcaption className="mt-1 space-y-1 text-xs text-muted">
        {chartFacts(chart).map((fact) => (
          <p key={fact}>{fact}</p>
        ))}
      </figcaption>
    </figure>
  );
}
