import { COLORS } from "./pdfWriter.js";
import { formatInteger, formatNumber, formatPercent, pdfText } from "./reportFormat.js";

// Draws one chart (the object built by the Day 7 ChartBuilder) into the PDF as VECTOR graphics
// (decision D85). The report is made on the server, so there is no browser to capture a Recharts
// picture from; instead the SAME chart data the Visualizations tab shows is drawn with jsPDF
// lines, rectangles and circles. The numbers are the real aggregates, nothing is typed in.
// Rules copied from the screen charts (D63): bars and histograms start at zero, line and
// scatter axes are automatic, gaps in a line stay gaps, colours are the DataLens chart colours.

const PALETTE = [
  [37, 99, 235], [22, 163, 106], [242, 181, 68], [239, 83, 80], [139, 92, 246],
  [6, 182, 212], [249, 115, 22], [100, 116, 139], [236, 72, 153], [132, 204, 22],
];
const OTHER_COLOR = [148, 163, 184];
const AXIS_TEXT = [71, 85, 105];
const GRID = COLORS.line;

const TITLE_HEIGHT = 34; // title + subtitle
const PLOT_HEIGHT = 190; // line, histogram and scatter plots
const BAR_ROW = 16;
const PIE_RADIUS = 70;

/** A "nice" axis: round bounds and about `count` ticks that include every value. */
export function niceScale(min, max, count = 5) {
  let low = min;
  let high = max;
  if (low === high) {
    const pad = Math.abs(low) * 0.1 || 1;
    low -= pad;
    high += pad;
  }
  const niceNumber = (range, round) => {
    const exponent = Math.floor(Math.log10(range));
    const fraction = range / 10 ** exponent;
    let nice;
    if (round) nice = fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10;
    else nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
    return nice * 10 ** exponent;
  };
  const step = niceNumber(niceNumber(high - low, false) / (count - 1), true);
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  const ticks = [];
  for (let index = first; index <= last && ticks.length < 14; index += 1) ticks.push(Number((index * step).toPrecision(12)));
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
}

// Up to `count` indexes spread evenly over 0..length-1, always including the first and the last.
function spreadIndexes(length, count) {
  if (length <= count) return [...Array(length).keys()];
  const picked = new Set();
  for (let i = 0; i < count; i += 1) picked.add(Math.round((i * (length - 1)) / (count - 1)));
  return [...picked];
}

function title(writer, chart, subtitle) {
  const { doc } = writer;
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...COLORS.ink);
  doc.text(pdfText(chart.title, 95), writer.left, writer.y + 11);
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...COLORS.note);
  doc.text(pdfText(subtitle, 130), writer.left, writer.y + 24);
}

// What was used and what was left out, in one line under the chart title.
function describe(chart, extra = []) {
  const { meta } = chart;
  const parts = [...extra];
  if (meta.usedRecords !== undefined) parts.push(`${formatInteger(meta.usedRecords)} of ${formatInteger(meta.totalRecords)} rows used`);
  if (meta.skippedMissing > 0) parts.push(`${formatInteger(meta.skippedMissing)} rows skipped (missing values)`);
  return parts.join("  |  ");
}

// The plot rectangle inside a block that starts at y0.
function frameFor(writer, y0) {
  return { left: writer.left + 54, right: writer.right - 10, top: y0 + TITLE_HEIGHT + 16, bottom: y0 + TITLE_HEIGHT + PLOT_HEIGHT - 34 };
}

function drawValueAxis(writer, frame, scale) {
  const { doc } = writer;
  const toY = (value) => frame.bottom - ((value - scale.min) / (scale.max - scale.min)) * (frame.bottom - frame.top);
  doc.setLineWidth(0.5).setFont("helvetica", "normal").setFontSize(7).setTextColor(...AXIS_TEXT);
  for (const tick of scale.ticks) {
    doc.setDrawColor(...GRID).line(frame.left, toY(tick), frame.right, toY(tick));
    doc.text(formatNumber(tick), frame.left - 4, toY(tick) + 2.5, { align: "right" });
  }
  doc.setDrawColor(...AXIS_TEXT).setLineWidth(0.75).line(frame.left, frame.top, frame.left, frame.bottom).line(frame.left, frame.bottom, frame.right, frame.bottom);
  return toY;
}

function axisTitles(writer, frame, xLabel, yLabel) {
  const { doc } = writer;
  doc.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(...AXIS_TEXT);
  doc.text(pdfText(xLabel, 60), (frame.left + frame.right) / 2, frame.bottom + 28, { align: "center" });
  doc.text(pdfText(yLabel, 40), writer.left, frame.top - 9);
}

// ---- one painter per chart type (same names as the Strategy classes of Day 7) ----

function paintBar(writer, chart) {
  const { doc } = writer;
  const rows = chart.data;
  const height = TITLE_HEIGHT + rows.length * BAR_ROW + 8;
  writer.ensureSpace(height);
  const y0 = writer.y;
  const valueLabel = chart.series[0]?.label ?? "Value";
  title(writer, chart, describe(chart, [valueLabel, rows.length < chart.meta.groupCount ? `top ${rows.length} of ${chart.meta.groupCount} groups` : null].filter(Boolean)));

  const labelWidth = 120;
  const barLeft = writer.left + labelWidth + 6;
  const maxBar = writer.right - barLeft - 62;
  const values = rows.map((row) => row.value);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const zeroX = barLeft + ((0 - low) / span) * maxBar;

  rows.forEach((row, index) => {
    const y = y0 + TITLE_HEIGHT + index * BAR_ROW;
    const width = (Math.abs(row.value) / span) * maxBar;
    const x = row.value >= 0 ? zeroX : zeroX - width;
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...COLORS.ink);
    doc.text(pdfText(row.label, 24), writer.left, y + 9);
    doc.setFillColor(...PALETTE[0]).rect(x, y + 1.5, Math.max(width, 0.5), BAR_ROW - 5, "F");
    doc.setTextColor(...AXIS_TEXT).text(formatNumber(row.value), Math.max(zeroX, x + width) + 4, y + 9);
  });
  doc.setDrawColor(...AXIS_TEXT).setLineWidth(0.75).line(zeroX, y0 + TITLE_HEIGHT, zeroX, y0 + TITLE_HEIGHT + rows.length * BAR_ROW);
  writer.y = y0 + height;
}

// Pie slices are drawn as many-sided polygons (jsPDF has no arc fill).
function sector(doc, cx, cy, radius, from, to) {
  const steps = Math.max(2, Math.ceil(((to - from) * 180) / Math.PI / 4));
  const points = [[cx, cy]];
  for (let i = 0; i <= steps; i += 1) {
    const angle = from + ((to - from) * i) / steps;
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  const lines = points.slice(1).map((point, i) => [point[0] - points[i][0], point[1] - points[i][1]]);
  doc.lines(lines, points[0][0], points[0][1], [1, 1], "F", true);
}

function paintPie(writer, chart) {
  const { doc } = writer;
  const slices = chart.data;
  const legendHeight = slices.length * 14;
  const height = TITLE_HEIGHT + Math.max(PIE_RADIUS * 2 + 10, legendHeight) + 6;
  writer.ensureSpace(height);
  const y0 = writer.y;
  title(writer, chart, describe(chart, [chart.series[0]?.label ?? "Share", `${slices.length} slices`]));

  const cx = writer.left + PIE_RADIUS + 8;
  const cy = y0 + TITLE_HEIGHT + PIE_RADIUS + 4;
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const colorOf = (slice, index) => (slice.isOther ? OTHER_COLOR : PALETTE[index % PALETTE.length]);

  if (slices.length === 1) {
    doc.setFillColor(...colorOf(slices[0], 0)).circle(cx, cy, PIE_RADIUS, "F");
  } else {
    let angle = -Math.PI / 2; // start at 12 o'clock
    slices.forEach((slice, index) => {
      const sweep = (slice.value / total) * Math.PI * 2;
      doc.setFillColor(...colorOf(slice, index));
      sector(doc, cx, cy, PIE_RADIUS, angle, angle + sweep);
      angle += sweep;
    });
  }
  doc.setFillColor(255, 255, 255).circle(cx, cy, PIE_RADIUS * 0.48, "F"); // donut hole

  const legendX = writer.left + PIE_RADIUS * 2 + 36;
  slices.forEach((slice, index) => {
    const y = y0 + TITLE_HEIGHT + 4 + index * 14;
    doc.setFillColor(...colorOf(slice, index)).rect(legendX, y, 8, 8, "F");
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...COLORS.ink);
    doc.text(pdfText(`${slice.label}  -  ${formatNumber(slice.value)} (${formatPercent(slice.percent)})`, 70), legendX + 14, y + 7);
  });
  writer.y = y0 + height;
}

function paintLine(writer, chart) {
  const { doc } = writer;
  const points = chart.data;
  const height = TITLE_HEIGHT + PLOT_HEIGHT;
  writer.ensureSpace(height);
  const y0 = writer.y;
  const { meta } = chart;
  title(writer, chart, describe(chart, [chart.series[0]?.label ?? "Value", `${meta.periodCount} periods by ${meta.granularity}`]));

  const frame = frameFor(writer, y0);
  const values = points.map((point) => point.value).filter((value) => value !== null);
  const toY = drawValueAxis(writer, frame, niceScale(Math.min(...values), Math.max(...values)));
  const toX = (index) => (points.length === 1 ? (frame.left + frame.right) / 2 : frame.left + 8 + (index / (points.length - 1)) * (frame.right - frame.left - 16));

  doc.setDrawColor(...PALETTE[0]).setLineWidth(1.4);
  points.forEach((point, index) => {
    const next = points[index + 1];
    if (point.value !== null && next && next.value !== null) doc.line(toX(index), toY(point.value), toX(index + 1), toY(next.value));
  });
  // Markers on every populated period (alone they are the only trace of an isolated point).
  if (points.length <= 60) {
    doc.setFillColor(...PALETTE[0]);
    points.forEach((point, index) => point.value !== null && doc.circle(toX(index), toY(point.value), 2, "F"));
  }
  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...AXIS_TEXT);
  for (const index of spreadIndexes(points.length, 8)) {
    doc.text(pdfText(points[index].period, 12), toX(index), frame.bottom + 11, { align: "center" });
  }
  axisTitles(writer, frame, chart.x.name, chart.series[0]?.label ?? "");
  writer.y = y0 + height;
}

function paintHistogram(writer, chart) {
  const { doc } = writer;
  const bins = chart.data;
  const height = TITLE_HEIGHT + PLOT_HEIGHT;
  writer.ensureSpace(height);
  const y0 = writer.y;
  const { meta } = chart;
  title(writer, chart, describe(chart, [`${meta.binCount} equal-width bins`, `mean ${formatNumber(meta.mean)}`, `median ${formatNumber(meta.median)}`]));

  const frame = frameFor(writer, y0);
  const toY = drawValueAxis(writer, frame, niceScale(0, Math.max(...bins.map((bin) => bin.count)))); // starts at zero (D63)
  const low = bins[0].binStart;
  const span = bins[bins.length - 1].binEnd - low || 1;
  const toX = (value) => frame.left + ((value - low) / span) * (frame.right - frame.left);

  doc.setFillColor(...PALETTE[0]).setDrawColor(255, 255, 255).setLineWidth(0.6);
  for (const bin of bins) {
    doc.rect(toX(bin.binStart), toY(bin.count), Math.max(toX(bin.binEnd) - toX(bin.binStart), 0.5), frame.bottom - toY(bin.count), "FD");
  }
  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...AXIS_TEXT);
  const edges = [...bins.map((bin) => bin.binStart), bins[bins.length - 1].binEnd];
  for (const index of spreadIndexes(edges.length, 9)) doc.text(formatNumber(edges[index]), toX(edges[index]), frame.bottom + 11, { align: "center" });
  axisTitles(writer, frame, chart.x.name, "Number of records");
  writer.y = y0 + height;
}

function paintScatter(writer, chart) {
  const { doc } = writer;
  const points = chart.data;
  const height = TITLE_HEIGHT + PLOT_HEIGHT;
  writer.ensureSpace(height);
  const y0 = writer.y;
  const { meta } = chart;
  const r = meta.correlation?.status === "analyzed" ? `Pearson r = ${formatNumber(meta.correlation.r)} (${meta.correlation.strength}, ${meta.correlation.n} pairs)` : null;
  title(
    writer,
    chart,
    describe(chart, [`${formatInteger(meta.plottedCount)} points${meta.sampled ? ` (every ${meta.sampleStep}th row shown)` : ""}`, r].filter(Boolean)),
  );

  const frame = frameFor(writer, y0);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const xScale = niceScale(Math.min(...xs), Math.max(...xs));
  const toY = drawValueAxis(writer, frame, niceScale(Math.min(...ys), Math.max(...ys)));
  const toX = (value) => frame.left + ((value - xScale.min) / (xScale.max - xScale.min)) * (frame.right - frame.left);

  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...AXIS_TEXT);
  for (const tick of xScale.ticks) doc.text(formatNumber(tick), toX(tick), frame.bottom + 11, { align: "center" });
  doc.setFillColor(...PALETTE[0]);
  doc.setGState(new doc.GState({ opacity: 0.65 })); // overlapping points stay visible
  for (const point of points) doc.circle(toX(point.x), toY(point.y), 1.8, "F");
  doc.setGState(new doc.GState({ opacity: 1 }));
  axisTitles(writer, frame, chart.x.name, chart.y.name);
  writer.y = y0 + height;
}

const PAINTERS = { bar: paintBar, pie: paintPie, line: paintLine, histogram: paintHistogram, scatter: paintScatter };

/** Draws one chart and any notes the chart builder attached. Returns nothing; moves writer.y down. */
export function paintChart(writer, chart) {
  const paint = PAINTERS[chart.chartType];
  if (!paint) throw new Error(`No PDF painter for chart type "${chart.chartType}".`);
  paint(writer, chart);
  for (const note of chart.notes ?? []) writer.note(note);
  writer.gap(10);
}
