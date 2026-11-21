import PageHeader from "../components/ui/PageHeader";
import ComingSoon from "../components/ui/ComingSoon";

// Route: /datasets
export default function DatasetsPage() {
  return (
    <>
      <PageHeader
        title="My Datasets"
        description="Manage and explore your uploaded datasets."
      />
      <ComingSoon
        title="Dataset history"
        planned="Planned: Days 4 and 12"
        description="Your stored datasets will be listed here."
        items={[
          "Open any dataset again, also after a server restart",
          "Delete a dataset (with confirmation) together with its records and file",
        ]}
      />
    </>
  );
}
