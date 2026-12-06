import { Plus, X } from "lucide-react";
import { useState } from "react";
import Button from "../../components/ui/Button";
import {
  AGGREGATION_LABELS, CHART_TYPES, aggregationsFor, changeType, changeX, changeY, defaultSelection, firstSupportedType, optionsFor, unsupportedReason,
} from "../charts/chartRules";
import { MAX_REPORT_CHARTS, chartAddProblems, describeChart } from "./reportRules";

// Chooses the charts that go into the report. It reuses the Visualization Explorer's rules
// (features/charts/chartRules.js), so only charts that make sense for the column types can be
// added, and the server draws them from the real rows with the same ChartBuilder.

const SELECT =
  "mt-1 h-9 w-full min-w-36 rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

function Field({ label, children }) {
  return (
    <label className="min-w-36 flex-1">
      <span className="block text-xs font-semibold text-ink">{label}</span>
      {children}
    </label>
  );
}

export default function ReportChartPicker({ columns, charts, onChange, disabled }) {
  const [selection, setSelection] = useState(() => {
    const type = firstSupportedType(columns);
    return type ? defaultSelection(type, columns) : null;
  });

  if (!selection) {
    return <p className="text-sm text-muted">No charts are available for this dataset: charts need a category, date or numeric column.</p>;
  }

  const { xOptions, yOptions, yMode } = optionsFor(selection.type, columns);
  const aggregations = aggregationsFor(selection.type, selection.y !== null);
  const problems = chartAddProblems(selection, charts, columns);
  const number = (value) => (value === "" ? null : Number(value));
  const xLabel = { scatter: "X axis (numeric)", histogram: "Column (numeric)", line: "Date column" }[selection.type] ?? "Group by (category)";

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Chart type" className="flex flex-wrap gap-2">
        {CHART_TYPES.map((chart) => {
          const reason = unsupportedReason(chart.id, columns);
          const active = chart.id === selection.type;
          return (
            <button
              key={chart.id}
              type="button"
              aria-pressed={active}
              disabled={disabled || Boolean(reason)}
              title={reason ?? undefined}
              onClick={() => setSelection((current) => changeType(current, chart.id, columns) ?? current)}
              className={`h-8 rounded-lg border px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40 ${
                active ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-ink hover:bg-app-bg"
              }`}
            >
              {chart.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3">
        <Field label={xLabel}>
          <select className={SELECT} disabled={disabled} value={selection.x ?? ""} onChange={(e) => setSelection((c) => changeX(c, Number(e.target.value), columns))}>
            {xOptions.map((column) => (
              <option key={column.index} value={column.index}>{column.name}</option>
            ))}
          </select>
        </Field>
        {yMode !== "none" && (
          <Field label={yMode === "required" ? "Y axis (numeric)" : "Value (numeric, optional)"}>
            <select className={SELECT} disabled={disabled} value={selection.y ?? ""} onChange={(e) => setSelection((c) => changeY(c, number(e.target.value)))}>
              {yMode === "optional" && <option value="">None: count records</option>}
              {yOptions.filter((column) => column.index !== selection.x).map((column) => (
                <option key={column.index} value={column.index}>{column.name}</option>
              ))}
            </select>
          </Field>
        )}
        {aggregations.length > 0 && (
          <Field label="Calculate">
            <select className={SELECT} disabled={disabled || aggregations.length === 1} value={selection.aggregation ?? ""} onChange={(e) => setSelection((c) => ({ ...c, aggregation: e.target.value }))}>
              {aggregations.map((name) => (
                <option key={name} value={name}>{AGGREGATION_LABELS[name]}</option>
              ))}
            </select>
          </Field>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button icon={Plus} variant="secondary" size="sm" disabled={disabled || problems.length > 0} onClick={() => onChange([...charts, selection])}>
          Add chart to report
        </Button>
        {problems.length > 0 && <span className="text-xs text-muted">{problems[0]}</span>}
      </div>

      {charts.length > 0 && (
        <ul aria-label="Charts in this report" className="space-y-2">
          {charts.map((chart, index) => (
            <li key={JSON.stringify(chart)} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-app-bg px-3 py-2 text-sm">
              <span className="min-w-0 truncate">{describeChart(chart, columns)}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove chart ${index + 1}: ${describeChart(chart, columns)}`}
                onClick={() => onChange(charts.filter((_, i) => i !== index))}
                className="rounded-md p-1 text-muted hover:bg-danger/10 hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">{charts.length} of {MAX_REPORT_CHARTS} charts chosen.</p>
    </div>
  );
}
