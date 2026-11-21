import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /reports   (FR-09)
export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Reports"
        description="Generate, view and manage analysis reports for your datasets."
      />
      <ComingSoon
        title="PDF reports"
        planned="Planned: Days 11 and 12"
        items={[
          "Choose which sections to include",
          "Download a multi-page PDF with real tables and charts",
          "Report history that survives a restart",
        ]}
      />
    </>
  );
}
