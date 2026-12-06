import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { pdfText } from "./reportFormat.js";

// PdfWriter (Day 11): a small layer over jsPDF that remembers where the next line goes and starts a
// new page when needed. The report sections only say WHAT to write (heading, paragraph, table);
// this class knows HOW and WHERE, so every section looks the same and nothing is cut off.
// Units are points; the page is A4 portrait.

export const PAGE = Object.freeze({ width: 595.28, height: 841.89, margin: 40, footer: 30 });

// DataLens colours (the HUD tokens) as RGB. The "note" grey is darker than the HUD muted text
// because small printed text needs more contrast.
export const COLORS = Object.freeze({
  primary: [37, 99, 235],
  primarySoft: [234, 242, 255],
  ink: [23, 32, 51],
  note: [86, 96, 116],
  line: [232, 237, 245],
  panel: [247, 249, 252],
  success: [22, 163, 106],
  warning: [242, 181, 68],
  error: [239, 83, 80],
});

export class PdfWriter {
  /** @param {{title: string, subject?: string}} options  document properties and footer text */
  constructor({ title, subject = "DataLens analysis report" }) {
    this.title = pdfText(title, 120);
    this.doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
    this.doc.setProperties({ title: this.title, subject, creator: "DataLens", author: "DataLens" });
    this.doc.setFont("helvetica", "normal");
    this.y = PAGE.margin; // top of the next thing to draw
  }

  get left() {
    return PAGE.margin;
  }
  get right() {
    return PAGE.width - PAGE.margin;
  }
  get width() {
    return PAGE.width - PAGE.margin * 2;
  }
  /** The lowest y that content may reach (the footer lives below it). */
  get bottom() {
    return PAGE.height - PAGE.margin - PAGE.footer;
  }

  newPage() {
    this.doc.addPage();
    this.y = PAGE.margin;
  }

  /** Starts a new page unless `height` more points still fit on this one. */
  ensureSpace(height) {
    if (this.y + height > this.bottom) this.newPage();
  }

  gap(points = 8) {
    this.y += points;
  }

  /** A top-level section title with a blue rule. Always starts with room for some content below it. */
  sectionHeading(text) {
    this.ensureSpace(140); // a heading never sits alone at the bottom of a page
    this.doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(...COLORS.ink);
    this.doc.text(pdfText(text, 80), this.left, this.y + 14);
    this.doc.setDrawColor(...COLORS.primary).setLineWidth(1.5).line(this.left, this.y + 22, this.right, this.y + 22);
    this.y += 36;
  }

  subheading(text) {
    this.ensureSpace(46);
    this.doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...COLORS.ink);
    this.doc.text(pdfText(text, 100), this.left, this.y + 10);
    this.y += 18;
  }

  /** Wrapped text, line by line, so a long paragraph can continue on the next page. */
  paragraph(text, { size = 9.5, color = COLORS.ink, bold = false, italic = false, after = 6, indent = 0 } = {}) {
    const style = bold ? "bold" : italic ? "italic" : "normal";
    this.doc.setFont("helvetica", style).setFontSize(size).setTextColor(...color);
    const lineHeight = size * 1.35;
    for (const line of this.doc.splitTextToSize(pdfText(text), this.width - indent)) {
      this.ensureSpace(lineHeight);
      // ensureSpace may have added a page; the font settings belong to the document, so they stay.
      this.doc.text(line, this.left + indent, this.y + size);
      this.y += lineHeight;
    }
    this.y += after;
  }

  /** Small grey explanation under a table or chart. */
  note(text) {
    this.paragraph(text, { size: 8, color: COLORS.note, italic: true, after: 8 });
  }

  /** A row of label/value cards, e.g. "Rows 12 000". `perRow` cards share the width. */
  statCards(items, perRow = 4) {
    const gapX = 8;
    const cardWidth = (this.width - gapX * (perRow - 1)) / perRow;
    const cardHeight = 44;
    for (let start = 0; start < items.length; start += perRow) {
      this.ensureSpace(cardHeight + 8);
      items.slice(start, start + perRow).forEach((item, offset) => {
        const x = this.left + offset * (cardWidth + gapX);
        this.doc.setFillColor(...COLORS.panel).setDrawColor(...COLORS.line).setLineWidth(0.75);
        this.doc.roundedRect(x, this.y, cardWidth, cardHeight, 5, 5, "FD");
        this.doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...COLORS.note);
        this.doc.text(pdfText(item.label, 30), x + 8, this.y + 14);
        this.doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...(item.color ?? COLORS.ink));
        this.doc.text(pdfText(item.value, Math.floor(cardWidth / 7)), x + 8, this.y + 33);
      });
      this.y += cardHeight + 8;
    }
  }

  /**
   * A table that continues on the next page when it is long (the header row repeats).
   * @param {{head: string[], body: Array<Array>, columnStyles?: object, fontSize?: number}} table
   */
  table({ head, body, columnStyles = {}, fontSize = 8 }) {
    this.ensureSpace(60);
    autoTable(this.doc, {
      startY: this.y,
      head: [head.map((cell) => pdfText(cell, 40))],
      body: body.map((row) => row.map((cell) => pdfText(cell, 90))),
      theme: "grid",
      margin: { top: PAGE.margin, left: this.left, right: PAGE.margin, bottom: PAGE.margin + PAGE.footer },
      styles: { font: "helvetica", fontSize, cellPadding: 3.5, textColor: COLORS.ink, lineColor: COLORS.line, lineWidth: 0.5, overflow: "linebreak" },
      headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: COLORS.panel },
      columnStyles,
    });
    this.y = this.doc.lastAutoTable.finalY + 12;
  }

  /** A framed block with a bold label, used for the AI summary so it can never pass as a measured result. */
  labelledBox(label, lines, { accent = COLORS.warning } = {}) {
    this.doc.setFont("helvetica", "normal").setFontSize(9.5);
    const wrapped = lines.flatMap((line) => this.doc.splitTextToSize(pdfText(line), this.width - 24));
    const lineHeight = 9.5 * 1.35;
    let remaining = wrapped;
    // The box may be taller than what is left on the page: draw it in pieces, one per page.
    while (remaining.length > 0) {
      this.ensureSpace(lineHeight * 2 + 34);
      const room = Math.floor((this.bottom - this.y - 34) / lineHeight);
      const piece = remaining.slice(0, Math.max(1, room));
      remaining = remaining.slice(piece.length);
      const height = piece.length * lineHeight + 30;
      this.doc.setFillColor(...COLORS.panel).setDrawColor(...accent).setLineWidth(1);
      this.doc.roundedRect(this.left, this.y, this.width, height, 5, 5, "FD");
      this.doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...COLORS.note);
      this.doc.text(pdfText(label, 110).toUpperCase(), this.left + 12, this.y + 15);
      this.doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...COLORS.ink);
      piece.forEach((line, index) => this.doc.text(line, this.left + 12, this.y + 28 + index * lineHeight));
      this.y += height + 8;
    }
  }

  /** Adds "DataLens | title" and "Page i of n" to every page, then returns the finished PDF. */
  finish() {
    const pageCount = this.doc.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      this.doc.setPage(page);
      const lineY = PAGE.height - PAGE.margin - 8;
      this.doc.setDrawColor(...COLORS.line).setLineWidth(0.75).line(this.left, lineY, this.right, lineY);
      this.doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...COLORS.note);
      this.doc.text(`DataLens  |  ${pdfText(this.title, 70)}`, this.left, lineY + 14);
      this.doc.text(`Page ${page} of ${pageCount}`, this.right, lineY + 14, { align: "right" });
    }
    return { buffer: Buffer.from(this.doc.output("arraybuffer")), pageCount };
  }
}
