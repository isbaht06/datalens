import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

// Standard page heading used by every screen: optional back link,
// title, description and a slot for action buttons on the right.
// Example: <PageHeader title="My Datasets" backTo={{ to: '/dashboard', label: 'Back to Overview' }} />
export default function PageHeader({ title, description, backTo, actions }) {
  return (
    <header className="mb-6">
      {backTo && (
        <Link
          to={backTo.to}
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backTo.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-muted">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  );
}
