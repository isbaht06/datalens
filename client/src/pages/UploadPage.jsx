import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /upload   (FR-01, FR-02)
export default function UploadPage() {
  return (
    <>
      <PageHeader
        title="Upload Dataset"
        description="Add a CSV or Excel file to analyse, explore and get AI-powered insights."
      />
      <ComingSoon
        title="Dataset upload"
        planned="Planned: Day 3"
        description="Upload and validation arrive next."
        items={[
          "Drag and drop or browse for a .csv or .xlsx file",
          "The size limit shown here comes from the server",
          "Clear messages for unsupported, empty, corrupt or oversized files",
        ]}
      />
    </>
  );
}
