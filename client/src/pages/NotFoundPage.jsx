import { SearchX } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";

// Shown for any URL that matches no route, inside the normal app shell.
export default function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={SearchX}
        title="Page not found"
        description="The page you are looking for doesn't exist or may have moved."
        action={<Button to="/dashboard">Go to Overview</Button>}
      />
    </Card>
  );
}
