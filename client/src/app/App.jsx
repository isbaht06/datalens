import { FolderOpen, Trash2, Upload } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import ErrorState from "../components/feedback/ErrorState";
import LoadingState from "../components/feedback/LoadingState";

// TEMPORARY (Step 2 only): visual check of the shared UI components.
// It is removed in Step 4. The buttons do nothing on purpose and no data is shown.
export default function App() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <PageHeader
        title="Component preview"
        description="Temporary page. Shows the shared DataLens components; buttons are inactive."
        actions={<Button icon={Upload}>Upload Dataset</Button>}
      />

      <Card>
        <h2 className="mb-4 text-base font-semibold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="danger" icon={Trash2}>
            Delete
          </Button>
          <Button variant="ghost">Ghost</Button>
          <Button size="sm">Small</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Card>

      <Card>
        <EmptyState
          icon={FolderOpen}
          title="Empty state example"
          description="This is how an empty section will look."
          action={<Button icon={Upload}>Upload Dataset</Button>}
        />
      </Card>

      <Card>
        <ErrorState
          title="Error state example"
          message="This is how errors will look."
          onRetry={() => {}}
        />
      </Card>

      <Card>
        <LoadingState message="Loading state example…" />
      </Card>
    </main>
  );
}
