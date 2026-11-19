import {
  Activity,
  Database,
  FileText,
  LayoutDashboard,
  Sparkles,
  Table,
  Upload,
} from "lucide-react";

// Single source of truth for the sidebar. Each item lists the URL patterns that
// highlight it, so /datasets/:id/analysis highlights "Analysis" and not "My Datasets".
// The entry routes (/analysis, /explorer, /assistant) hold no page logic: they send
// the user to the matching dataset page, or show a dataset-selection state.
export const NAV_ITEMS = [
  {
    label: "Overview",
    to: "/dashboard",
    icon: LayoutDashboard,
    activePatterns: [/^\/dashboard$/],
  },
  {
    label: "Upload Dataset",
    to: "/upload",
    icon: Upload,
    activePatterns: [/^\/upload$/],
  },
  {
    label: "My Datasets",
    to: "/datasets",
    icon: Database,
    activePatterns: [/^\/datasets$/, /^\/datasets\/[^/]+$/],
  },
  {
    label: "Analysis",
    to: "/analysis",
    icon: Activity,
    activePatterns: [/^\/analysis$/, /^\/datasets\/[^/]+\/analysis$/],
  },
  {
    label: "Data Explorer",
    to: "/explorer",
    icon: Table,
    activePatterns: [/^\/explorer$/, /^\/datasets\/[^/]+\/explorer$/],
  },
  {
    label: "AI Assistant",
    to: "/assistant",
    icon: Sparkles,
    activePatterns: [/^\/assistant$/, /^\/datasets\/[^/]+\/assistant$/],
  },
  {
    label: "Reports",
    to: "/reports",
    icon: FileText,
    activePatterns: [/^\/reports(\/[^/]+)?$/],
  },
];

// True when the current URL belongs to this navigation item.
export function isNavItemActive(item, pathname) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname; // ignore trailing slash
  return item.activePatterns.some((pattern) => pattern.test(path));
}
