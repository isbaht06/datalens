import { SectionDecorator } from "../SectionDecorator.js";
import { COLORS } from "../pdfWriter.js";

// Section "AI Summary" (optional): a short explanation written by Gemini from the saved analysis.
// It is clearly labelled as AI-generated and shows the facts the model says it used, so a reader
// can check them against the tables of this report (PRD section 4, "optional clearly labeled AI summary").
export class AiSummarySectionDecorator extends SectionDecorator {
  get key() {
    return "aiSummary";
  }

  renderSection({ writer, analysis, aiSummary }) {
    writer.sectionHeading("AI Summary");
    writer.labelledBox("AI-generated summary - not a calculated result", [aiSummary.answer]);

    if (aiSummary.groundedFacts.length > 0) {
      writer.subheading("Facts the AI relied on");
      for (const fact of aiSummary.groundedFacts) writer.paragraph(`- ${fact}`, { size: 9, after: 2, indent: 8 });
      writer.gap(4);
    }
    if (aiSummary.limitations) writer.paragraph(`Limitations: ${aiSummary.limitations}`, { size: 9, color: COLORS.note });
    writer.note(
      `Written by the Gemini model "${aiSummary.model}" from the saved analysis (version ${analysis.version}). AI text can contain mistakes: check it against the tables and charts of this report.`,
    );
  }
}
