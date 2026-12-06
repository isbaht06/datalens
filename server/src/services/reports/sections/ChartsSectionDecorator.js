import { SectionDecorator } from "../SectionDecorator.js";
import { paintChart } from "../chartPainter.js";

// Section "Charts": the charts the user selected. They were built by the Day 7 ChartBuilder from
// the real rows (context.charts) and are drawn here as vector graphics (decision D85).
export class ChartsSectionDecorator extends SectionDecorator {
  get key() {
    return "charts";
  }

  renderSection({ writer, charts }) {
    writer.sectionHeading("Charts");
    writer.note("Each chart is calculated from the rows of the uploaded file with the same rules as the Visualizations tab.");
    for (const chart of charts) paintChart(writer, chart);
  }
}
