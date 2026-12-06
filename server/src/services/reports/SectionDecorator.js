import { ReportComponent } from "./ReportComponent.js";

// The abstract DECORATOR of the Decorator pattern. It IS a ReportComponent (so it can be wrapped
// again) and it HAS a ReportComponent (the one it wraps). render() is a fixed recipe:
//   1. let the wrapped report draw itself,
//   2. draw this decorator's own section.
// Concrete decorators only implement `key` and renderSection(); they never touch the wrapped one.
export class SectionDecorator extends ReportComponent {
  /** @param {ReportComponent} component  the report to add this section to */
  constructor(component) {
    super();
    if (new.target === SectionDecorator) {
      throw new TypeError("SectionDecorator is abstract and cannot be created directly.");
    }
    if (!(component instanceof ReportComponent)) {
      throw new TypeError("A SectionDecorator must wrap a ReportComponent.");
    }
    this.component = component;
  }

  /** The section key, e.g. "statistics". Matches the keys of REPORT_SECTIONS. */
  get key() {
    throw new Error(`${this.constructor.name} must implement the "key" getter.`);
  }

  get sections() {
    return [...this.component.sections, this.key];
  }

  render(context) {
    this.component.render(context); // the wrapped report first ...
    this.renderSection(context); // ... then this section
  }

  /** Draws this section. Called after everything it wraps has been drawn. */
  renderSection() {
    throw new Error(`${this.constructor.name} must implement renderSection(context).`);
  }
}
