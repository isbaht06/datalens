// Pure layout helpers for the PNG export (node --test). The canvas code in exportChartPng.js
// passes in a `measure(text) -> pixel width` function, so these run without a browser.

/** Splits text into lines no wider than maxWidth (words stay whole; an overlong word gets its own line). */
export function wrapText(text, measure, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measure(candidate) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Places legend entries left to right and wraps to a new row when the row is full.
 * @returns {{ rows: Array<Array<{label, color, x}>>, width: number }} x is the offset in the row
 */
export function layoutLegend(items, measure, maxWidth, { swatch = 12, gap = 8, spacing = 20 } = {}) {
  const rows = [];
  let row = [];
  let x = 0;
  for (const item of items) {
    const width = swatch + gap + measure(item.label);
    if (row.length > 0 && x + width > maxWidth) {
      rows.push(row);
      row = [];
      x = 0;
    }
    row.push({ ...item, x });
    x += width + spacing;
  }
  if (row.length > 0) rows.push(row);
  return { rows, width: maxWidth };
}

/** Pixel size of the exported picture for a given chart size and amount of text. */
export function exportSize({ chartWidth, chartHeight, titleLines, subtitleLines, legendRows, padding = 24, lineHeight = 20 }) {
  const headerHeight = titleLines * 26 + subtitleLines * lineHeight + 12;
  const legendHeight = legendRows > 0 ? legendRows * lineHeight + 16 : 0;
  return {
    width: chartWidth + padding * 2,
    height: padding + headerHeight + chartHeight + legendHeight + 28 + padding / 2,
    headerHeight,
    legendHeight,
  };
}
