import { Bar, BarChart, CartesianGrid, Cell, Label, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber } from "../analysis/analysisFormat";
import { AXIS_TEXT, CHART_COLORS, GRID_COLOR, formatAxisNumber, formatBinLabel, niceAxis, sliceColor, truncateLabel } from "./chartFormat";

// Draws ONE chart from a chart result of GET /api/datasets/:id/charts (or a stored trend series).
// It only draws what it is given: every value comes from the result. Animations are off so the
// chart on screen is always the finished picture (and the PNG export matches it).
// Colours are fixed hex values because the SVG is also drawn onto a canvas for the export.
//
// `width` / `height` (numbers) fix the size; without `width` the chart fills its container
// (Recharts 3 gives the measured size to the chart through context).

const TICK = { fontSize: 12, fill: AXIS_TEXT };
const AXIS_LINE = { stroke: "#CBD5E1" };
const TOOLTIP_STYLE = { borderRadius: 8, border: `1px solid ${GRID_COLOR}`, fontSize: 12 };
const MARGIN = { top: 12, right: 20, bottom: 8, left: 8 };

const axisLabel = (value, props) => <Label value={value} fill={AXIS_TEXT} fontSize={12} {...props} />;

function BarView({ chart, size }) {
  const crowded = chart.data.length > 6;
  const xTitle = chart.x.name;
  const yTitle = chart.series[0].label;
  // Bars always start at zero (negative values included), so bar heights are honest.
  const values = chart.data.map((bar) => bar.value);
  const axis = niceAxis(Math.min(...values), Math.max(...values));
  return (
    <BarChart {...size} data={chart.data} margin={{ ...MARGIN, bottom: crowded ? 24 : 12 }}>
      <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} />
      <XAxis dataKey="label" interval={0} tick={TICK} axisLine={AXIS_LINE} tickFormatter={(value) => truncateLabel(value)} angle={crowded ? -30 : 0} textAnchor={crowded ? "end" : "middle"} height={crowded ? 76 : 48}>
        {axisLabel(xTitle, { position: "insideBottom", offset: crowded ? -18 : -2 })}
      </XAxis>
      <YAxis tick={TICK} axisLine={AXIS_LINE} tickFormatter={formatAxisNumber} domain={axis.domain} ticks={axis.ticks} width={68}>
        {axisLabel(yTitle, { angle: -90, position: "insideLeft", offset: 4, style: { textAnchor: "middle" } })}
      </YAxis>
      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, _name, item) => [`${formatNumber(value)} (${formatNumber(item.payload.count)} rows)`, yTitle]} />
      <Bar dataKey="value" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
    </BarChart>
  );
}

function HistogramView({ chart, size }) {
  const data = chart.data.map((bin) => ({ ...bin, label: formatBinLabel(bin) }));
  const axis = niceAxis(0, Math.max(...data.map((bin) => bin.count)), { integer: true });
  return (
    <BarChart {...size} data={data} margin={{ ...MARGIN, bottom: 24 }} barCategoryGap={1}>
      <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} />
      <XAxis dataKey="label" interval={data.length > 12 ? "preserveStartEnd" : 0} tick={TICK} axisLine={AXIS_LINE} angle={-30} textAnchor="end" height={76}>
        {axisLabel(chart.x.name, { position: "insideBottom", offset: -18 })}
      </XAxis>
      <YAxis tick={TICK} axisLine={AXIS_LINE} allowDecimals={false} domain={axis.domain} ticks={axis.ticks} width={56}>
        {axisLabel("Number of records", { angle: -90, position: "insideLeft", offset: 4, style: { textAnchor: "middle" } })}
      </YAxis>
      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [formatNumber(value), "Records"]} labelFormatter={(label) => `${chart.x.name}: ${label}`} />
      <Bar dataKey="count" fill={CHART_COLORS[0]} isAnimationActive={false} />
    </BarChart>
  );
}

function LineView({ chart, size }) {
  const yTitle = chart.series[0].label;
  return (
    <LineChart {...size} data={chart.data} margin={{ ...MARGIN, bottom: 20 }}>
      <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} />
      <XAxis dataKey="period" interval="preserveStartEnd" minTickGap={24} tick={TICK} axisLine={AXIS_LINE}>
        {axisLabel(chart.x.name, { position: "insideBottom", offset: -14 })}
      </XAxis>
      <YAxis tick={TICK} axisLine={AXIS_LINE} tickFormatter={formatAxisNumber} domain={["auto", "auto"]} width={68}>
        {axisLabel(yTitle, { angle: -90, position: "insideLeft", offset: 4, style: { textAnchor: "middle" } })}
      </YAxis>
      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [value === null ? "No data" : formatNumber(value), yTitle]} />
      {/* connectNulls is false: a period without data is a visible gap, never a zero. */}
      <Line type="linear" dataKey="value" stroke={CHART_COLORS[0]} strokeWidth={2} dot={{ r: 3, fill: CHART_COLORS[0] }} connectNulls={false} isAnimationActive={false} />
    </LineChart>
  );
}

function ScatterView({ chart, size }) {
  return (
    <ScatterChart {...size} margin={{ ...MARGIN, bottom: 20 }}>
      <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} />
      <XAxis type="number" dataKey="x" name={chart.x.name} tick={TICK} axisLine={AXIS_LINE} tickFormatter={formatAxisNumber} domain={["auto", "auto"]}>
        {axisLabel(chart.x.name, { position: "insideBottom", offset: -14 })}
      </XAxis>
      <YAxis type="number" dataKey="y" name={chart.y.name} tick={TICK} axisLine={AXIS_LINE} tickFormatter={formatAxisNumber} domain={["auto", "auto"]} width={68}>
        {axisLabel(chart.y.name, { angle: -90, position: "insideLeft", offset: 4, style: { textAnchor: "middle" } })}
      </YAxis>
      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} formatter={(value) => formatNumber(value)} />
      <Scatter data={chart.data} fill={CHART_COLORS[0]} fillOpacity={0.75} isAnimationActive={false} />
    </ScatterChart>
  );
}

function PieView({ chart, size }) {
  // Slices of 5% or more get a percentage label; smaller ones are readable in the legend.
  // Our own `percent` field (0-100, from the server) is on payload; Recharts' prop of the same
  // name is replaced by it, so the label reads the payload.
  const label = ({ payload }) => (payload.percent >= 5 ? `${Math.round(payload.percent)}%` : "");
  return (
    <PieChart {...size} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [`${formatNumber(value)}`, name]} />
      <Pie data={chart.data} dataKey="value" nameKey="label" innerRadius="48%" outerRadius="82%" paddingAngle={1} label={label} labelLine={false} stroke="#FFFFFF" isAnimationActive={false}>
        {chart.data.map((slice, index) => (
          <Cell key={slice.label} fill={sliceColor(slice, index)} />
        ))}
      </Pie>
    </PieChart>
  );
}

const VIEWS = { bar: BarView, histogram: HistogramView, line: LineView, scatter: ScatterView, pie: PieView };

export default function ChartCanvas({ chart, width, height = 380 }) {
  const View = VIEWS[chart.chartType];
  if (!View) return null;
  // Fixed size (used by the smoke test): no container measuring needed.
  if (width) return <View chart={chart} size={{ width, height }} />;
  // Normal use: Recharts measures the container and gives its size to the chart.
  return (
    <ResponsiveContainer width="100%" height={height}>
      <View chart={chart} />
    </ResponsiveContainer>
  );
}
