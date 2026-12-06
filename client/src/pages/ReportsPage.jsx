import PageHeader from "../components/ui/PageHeader";
import ReportsPanel from "../features/reports/ReportsPanel";

// Route: /reports   (FR-09)
export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Reports"
        description="Generate PDF reports from your analysis and open the ones you made before."
      />
      <ReportsPanel />
    </>
  );
}
