import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import AppLayout from "../components/layout/AppLayout";
import { NAV_ITEMS, isNavItemActive } from "../components/layout/navItems";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import PageHeader from "../components/ui/PageHeader";

// TEMPORARY (Step 3 only): one placeholder page for every URL inside the shell.
// It shows only the current path. Step 4 replaces this with the real routes.
function TempPage() {
  const { pathname } = useLocation();
  const item = NAV_ITEMS.find((candidate) =>
    isNavItemActive(candidate, pathname),
  );

  return (
    <>
      <PageHeader
        title={item ? item.label : "DataLens"}
        description="Temporary placeholder page. Real content arrives in later steps."
      />
      <Card>
        <p className="text-sm text-muted">
          Current path: <code className="text-ink">{pathname}</code>
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
        </div>
      </Card>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The landing page is built in Step 5; for now "/" opens the dashboard. */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route element={<AppLayout />}>
          <Route path="*" element={<TempPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
