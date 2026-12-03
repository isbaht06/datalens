import { exportSize, layoutLegend, wrapText } from "./exportLayout.js";

// Saves the chart that is on screen as a real PNG file, with no extra library.
//   1. the chart's <svg> (drawn by Recharts) is copied and serialized to text,
//   2. the browser draws that SVG onto a canvas (2x for sharp text) together with a white
//      background, the title, a subtitle line, the legend and a footer,
//   3. the canvas is saved as a PNG and downloaded.
// The picture therefore shows exactly what is on screen: same data, same axes, same colours.
// Every failure throws an Error with a readable message; the caller shows it to the user.

const SVG_NS = "http://www.w3.org/2000/svg";
const FONT = "Inter, 'Segoe UI', Arial, sans-serif";
const SCALE = 2;
const PADDING = 24;
const INK = "#172033";
const MUTED = "#7B8495";

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The browser could not draw the chart as an image."));
    image.src = url;
  });
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The browser could not create the PNG file."))), "image/png");
  });
}

// Copy of the chart SVG that can be drawn on its own (no page CSS needed).
function prepareSvg(svgElement, width, height) {
  const clone = svgElement.cloneNode(true);
  clone.setAttribute("xmlns", SVG_NS);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  if (!clone.getAttribute("viewBox")) clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
  clone.setAttribute("font-family", FONT);
  return new XMLSerializer().serializeToString(clone);
}

function triggerDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * @param {{ svgElement: SVGSVGElement|null, title: string, subtitle?: string,
 *   legend?: Array<{label: string, color: string}>, footer?: string, fileName: string }} options
 * @returns {Promise<{ fileName: string, width: number, height: number, bytes: number }>}
 */
export async function exportChartPng({ svgElement, title, subtitle = "", legend = [], footer = "", fileName }) {
  if (!svgElement) throw new Error("The chart is not on the page yet, so it cannot be saved.");
  const rect = svgElement.getBoundingClientRect();
  const chartWidth = Math.round(rect.width);
  const chartHeight = Math.round(rect.height);
  if (chartWidth < 10 || chartHeight < 10) throw new Error("The chart has no visible size. Make the window wider and try again.");

  const svgText = prepareSvg(svgElement, chartWidth, chartHeight);
  const svgUrl = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }));
  let image;
  try {
    image = await loadImage(svgUrl);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  // Text layout needs a canvas context to measure with.
  const measureCanvas = document.createElement("canvas");
  const measureContext = measureCanvas.getContext("2d");
  if (!measureContext) throw new Error("This browser cannot draw the picture (canvas is not available).");
  const measureWith = (font) => (text) => {
    measureContext.font = font;
    return measureContext.measureText(text).width;
  };
  const textWidth = Math.max(chartWidth, 360);
  const titleLines = wrapText(title, measureWith(`bold 18px ${FONT}`), textWidth);
  const subtitleLines = subtitle ? wrapText(subtitle, measureWith(`13px ${FONT}`), textWidth) : [];
  const legendLayout = layoutLegend(legend, measureWith(`13px ${FONT}`), textWidth);

  const size = exportSize({
    chartWidth: textWidth,
    chartHeight,
    titleLines: titleLines.length,
    subtitleLines: subtitleLines.length,
    legendRows: legendLayout.rows.length,
    padding: PADDING,
  });

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.width * SCALE);
  canvas.height = Math.round(size.height * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the picture (canvas is not available).");
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.textBaseline = "top";

  let y = PADDING;
  ctx.fillStyle = INK;
  ctx.font = `bold 18px ${FONT}`;
  for (const line of titleLines) {
    ctx.fillText(line, PADDING, y);
    y += 26;
  }
  ctx.fillStyle = MUTED;
  ctx.font = `13px ${FONT}`;
  for (const line of subtitleLines) {
    ctx.fillText(line, PADDING, y);
    y += 20;
  }
  y += 12;

  ctx.drawImage(image, PADDING + (textWidth - chartWidth) / 2, y, chartWidth, chartHeight);
  y += chartHeight + 8;

  ctx.font = `13px ${FONT}`;
  for (const row of legendLayout.rows) {
    for (const item of row) {
      ctx.fillStyle = item.color;
      ctx.fillRect(PADDING + item.x, y + 3, 12, 12);
      ctx.fillStyle = INK;
      ctx.fillText(item.label, PADDING + item.x + 20, y);
    }
    y += 20;
  }

  if (footer) {
    ctx.fillStyle = MUTED;
    ctx.font = `11px ${FONT}`;
    ctx.fillText(footer, PADDING, size.height - PADDING / 2 - 14);
  }

  const blob = await canvasToBlob(canvas);
  triggerDownload(blob, fileName);
  return { fileName, width: canvas.width, height: canvas.height, bytes: blob.size };
}
