import { useParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /reports/:id
export default function ReportDetailPage() {
  const { id } = useParams();

  return (
    <>
      <PageHeader
        title="Report Details"
        description={`Report ID: ${id}`}
        backTo={{ to: "/reports", label: "Back to Reports" }}
      />
      <ComingSoon
        title="Report information"
        planned="Planned: Day 12"
        items={[
          "Report metadata, included sections and page count",
          "View and download the stored PDF",
        ]}
      />
    </>
  );
}
