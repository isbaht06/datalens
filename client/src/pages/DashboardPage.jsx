import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /dashboard
export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Overview"
        description="Your datasets, analyses and reports at a glance."
      />
      <ComingSoon
        title="Dashboard overview"
        planned="Planned: Days 4 and 12"
        description="This screen will summarise your real records."
        items={[
          "Totals for datasets, analysed rows, analyses and reports, counted from stored records",
          "Your most recent datasets",
          "Recent activity built from real upload, analysis and report events",
        ]}
      />
    </>
  );
}
