import {
  Activity,
  Download,
  FileText,
  MousePointerClick,
  Sparkles,
  Upload,
} from "lucide-react";

// Static marketing copy for the landing page. Every line must describe a feature that
// maps to the nine functional requirements. No numbers, no metrics, no sharing claims.

export const FEATURES = [
  {
    icon: Activity,
    title: "Automated Data Analysis",
    description:
      "Statistics, missing and duplicate values, outliers, patterns and date trends (when your data has dates), calculated from your file with no formulas or code.",
  },
  {
    icon: MousePointerClick,
    title: "Interactive Visualizations",
    description:
      "Pick chart types and columns and explore charts built from your real data.",
  },
  {
    icon: Sparkles,
    title: "AI Data Assistant",
    description:
      "Ask questions in plain language. Answers rely on statistics computed from your dataset.",
  },
  {
    icon: FileText,
    title: "PDF Reports",
    description:
      "Download a multi-page report with the sections and charts you choose.",
  },
];

export const STEPS = [
  {
    icon: Upload,
    title: "Upload Your Dataset",
    description: "Add a CSV or Excel (.xlsx) file.",
  },
  {
    icon: Activity,
    title: "Explore & Analyse",
    description: "Review statistics, quality checks, patterns and charts.",
  },
  {
    icon: Download,
    title: "Download Your Report",
    description: "Export the results as a PDF.",
  },
];
