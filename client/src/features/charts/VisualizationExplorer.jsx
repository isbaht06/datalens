import { BarChart3, ChartNoAxesColumn } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import Card from "../../components/ui/Card";
import EmptyState from "../../components/ui/EmptyState";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getChart } from "../../services/api";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import ChartPanel from "./ChartPanel";
import {
  AGGREGATION_LABELS,
  BIN_RANGE,
  CHART_TYPES,
  GRANULARITY_OPTIONS,
  LIMIT_RANGES,
  aggregationsFor,
  buildChartParams,
  changeType,
  changeX,
  changeY,
  defaultSelection,
  firstSupportedType,
  optionsFor,
  requestKey,
  unsupportedReason,
  validateSelection,
} from "./chartRules";

// Visualization Explorer (FR-06): the user picks a chart type and columns, the server calculates
// the chart from the real rows, and the result is drawn with Recharts. Only choices that make
// sense for the column types are offered; anything else is disabled or explained, and the
// server re-checks every request. Nothing on this screen is sample data.

const FIELD = "block text-xs font-semibold text-ink";
const SELECT =
  "mt-1 h-9 w-full min-w-40 rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";
const BIN_CHOICES = [5, 8, 10, 12, 15, 20, 25, 30];

function Field({ label, children }) {
  return (
    <label className="min-w-40 flex-1">
      <span className={FIELD}>{label}</span>
      {children}
    </label>
  );
}

// Loads and shows ONE chart. The parent gives it a new `key` for every different request, so a
// new selection always starts in the loading state and an old answer can never replace it.
function ChartLoader({ datasetId, params, datasetLabel }) {
  const load = useCallback(
    () => getChart(datasetId, params),
    [datasetId, params],
  );
  const { status, data, error, reload } = useAsyncData(load);

  if (status === "loading")
    return <LoadingPanel label="Calculating the chart from your data…" />;
  if (status === "error") {
    // The server refused the selection (for example a constant column): explain, do not alarm.
    if (error?.code === "INVALID_CHART_REQUEST") {
      return (
        <div
          role="status"
          className="rounded-xl border border-warning/60 bg-warning/10 p-4 text-sm text-ink"
        >
          <p className="font-semibold">This selection cannot be charted</p>
          <p className="mt-1">{error.message}</p>
          <p className="mt-1 text-xs text-muted">
            Try another column, aggregation or chart type.
          </p>
        </div>
      );
    }
    return (
      <ErrorPanel
        title="Could not build the chart"
        error={error}
        onRetry={reload}
      />
    );
  }
  return <ChartPanel chart={data} datasetLabel={datasetLabel} />;
}

export default function VisualizationExplorer({
  datasetId,
  columns,
  datasetLabel,
}) {
  const [selection, setSelection] = useState(() => {
    const type = firstSupportedType(columns);
    return type ? defaultSelection(type, columns) : null;
  });

  //validates whether the selected chart and columns are compatible.
  const problems = useMemo(
    () => (selection ? validateSelection(selection, columns) : []),
    [selection, columns],
  );
  const params = useMemo(
    () =>
      selection && problems.length === 0 ? buildChartParams(selection) : null,
    [selection, problems],
  );

  if (!selection) {
    return (
      <Card>
        <EmptyState
          icon={BarChart3}
          title="No charts are available for this dataset"
          description="Charts need at least one category, date or numeric column. IDs, codes and empty columns cannot be charted."
        />
      </Card>
    );
  }

  const { xOptions, yOptions, yMode } = optionsFor(selection.type, columns);
  const aggregations = aggregationsFor(selection.type, selection.y !== null);
  const unavailable = CHART_TYPES.map((chart) => ({
    ...chart,
    reason: unsupportedReason(chart.id, columns),
  })).filter((chart) => chart.reason);
  const limitRange = LIMIT_RANGES[selection.type];
  const update = (patch) =>
    setSelection((current) => ({ ...current, ...patch }));
  const number = (value) => (value === "" ? null : Number(value));

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-base font-semibold text-ink">
          Visualization Explorer
        </h2>
        <p className="mb-4 mt-1 text-xs text-muted">
          Choose a chart and the columns to show. Every chart is calculated from
          the rows of the uploaded file.
        </p>

        <div
          role="group"
          aria-label="Chart type"
          className="mb-4 flex flex-wrap gap-2"
        >
          {CHART_TYPES.map((chart) => {
            const reason = unsupportedReason(chart.id, columns);
            const active = chart.id === selection.type;
            return (
              <button
                key={chart.id}
                type="button"
                aria-pressed={active}
                disabled={Boolean(reason)}
                title={reason ?? undefined}
                onClick={() =>
                  setSelection(
                    (current) =>
                      changeType(current, chart.id, columns) ?? current,
                  )
                }
                className={`h-9 rounded-lg border px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-surface text-ink hover:bg-app-bg"
                }`}
              >
                {chart.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-4">
          <Field
            label={
              selection.type === "scatter"
                ? "X axis (numeric)"
                : selection.type === "histogram"
                  ? "Column (numeric)"
                  : selection.type === "line"
                    ? "Date column"
                    : "Group by (category)"
            }
          >
            <select
              className={SELECT}
              value={selection.x ?? ""}
              onChange={(e) =>
                setSelection((c) => changeX(c, Number(e.target.value), columns))
              }
            >
              {xOptions.map((column) => (
                <option key={column.index} value={column.index}>
                  {column.name}
                </option>
              ))}
            </select>
          </Field>

          {yMode !== "none" && (
            <Field
              label={
                yMode === "required"
                  ? "Y axis (numeric)"
                  : "Value (numeric, optional)"
              }
            >
              <select
                className={SELECT}
                value={selection.y ?? ""}
                onChange={(e) =>
                  setSelection((c) => changeY(c, number(e.target.value)))
                }
              >
                {yMode === "optional" && (
                  <option value="">None: count records</option>
                )}
                {yOptions
                  .filter((column) => column.index !== selection.x)
                  .map((column) => (
                    <option key={column.index} value={column.index}>
                      {column.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}

          {aggregations.length > 0 && (
            <Field label="Calculate">
              <select
                className={SELECT}
                value={selection.aggregation ?? ""}
                disabled={aggregations.length === 1}
                onChange={(e) => update({ aggregation: e.target.value })}
              >
                {aggregations.map((name) => (
                  <option key={name} value={name}>
                    {AGGREGATION_LABELS[name]}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {selection.type === "line" && (
            <Field label="Time period">
              <select
                className={SELECT}
                value={selection.granularity}
                onChange={(e) => update({ granularity: e.target.value })}
              >
                {GRANULARITY_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {selection.type === "histogram" && (
            <Field label="Bins">
              <select
                className={SELECT}
                value={selection.bins ?? ""}
                onChange={(e) => update({ bins: number(e.target.value) })}
              >
                <option value="">Automatic</option>
                {BIN_CHOICES.filter(
                  (count) => count >= BIN_RANGE.min && count <= BIN_RANGE.max,
                ).map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {limitRange && (
            <Field
              label={
                selection.type === "pie"
                  ? "Slices to show"
                  : "Bars to show (top)"
              }
            >
              <select
                className={SELECT}
                value={selection.limit}
                onChange={(e) => update({ limit: Number(e.target.value) })}
              >
                {Array.from(
                  { length: limitRange.max - limitRange.min + 1 },
                  (_, i) => limitRange.min + i,
                ).map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        {unavailable.length > 0 && (
          <details className="mt-4 text-xs text-muted">
            <summary className="cursor-pointer font-semibold">
              Why are some chart types disabled?
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {unavailable.map((chart) => (
                <li key={chart.id}>
                  <span className="font-semibold text-ink">{chart.label}:</span>{" "}
                  {chart.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card>
        {problems.length > 0 ? (
          <div
            role="alert"
            className="rounded-xl border border-warning/60 bg-warning/10 p-4 text-sm text-ink"
          >
            <p className="flex items-center gap-2 font-semibold">
              <ChartNoAxesColumn className="h-4 w-4" aria-hidden="true" />{" "}
              Complete the selection to see the chart
            </p>
            <ul className="mt-2 list-disc pl-5">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        ) : (
          <ChartLoader
            key={requestKey(params)}
            datasetId={datasetId}
            params={params}
            datasetLabel={datasetLabel}
          />
        )}
      </Card>
    </div>
  );
}
