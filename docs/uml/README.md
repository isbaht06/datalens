# DataLens UML sources 

Editable Mermaid sources:
Render them with any Mermaid viewer: GitHub (paste a file inside a ```mermaid fence), the VS Code
extension "Markdown Preview Mermaid Support", or https://mermaid.live (paste the file content).
To export a PNG/SVG for the Word report: `npx @mermaid-js/mermaid-cli -i 01-use-case.mmd -o 01-use-case.svg`.

| File | Diagram |
| --- | --- |
| `01-use-case.mmd` | Use cases of the single user (FR-01 to FR-09 plus supporting use cases) |
| `02-components.mmd` | Frontend and backend components, services, models, storage, external services |
| `03-class-patterns.mmd` | Classes of the three design patterns (Factory Method, Strategy, Decorator) |
| `04-sequence-upload-analyze-report.mmd` | Upload, persistence, analysis and report generation |
| `05-sequence-delete-cleanup.mmd` | Dataset deletion and related cleanup |

Rules followed: only classes, modules and methods that exist in `server/src` and `client/src` appear.
Controllers are modules (factory functions) named after the UML control classes (decision D7), and the
services are factory functions (`createDatasetService`, ...), not classes, so they are drawn as components.
Mermaid has no native use-case notation, so diagram 01 uses a flowchart (actor, ellipse-style use cases).
