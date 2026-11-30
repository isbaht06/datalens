import { ANALYSIS_TABS } from "./tabRules";

// Tab bar of the Analysis page. The active tab is controlled by the parent (URL state).
export default function AnalysisTabs({ active, onChange }) {
  // overflow-x-auto lets the tabs scroll sideways on narrow screens. It also makes vertical
  // overflow "auto", so nothing may stick out below: no negative margins and an inset focus
  // ring (the old -mb-px and outer ring caused a small vertical scrollbar).
  return (
    <div role="tablist" aria-label="Analysis sections" className="flex gap-1 overflow-x-auto border-b border-line">
      {ANALYSIS_TABS.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`analysis-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls="analysis-tabpanel"
            onClick={() => onChange(tab.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
              selected
                ? "border-primary text-primary"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
