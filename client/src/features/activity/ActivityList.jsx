import { BarChart3, FileText, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState";
import { formatReportDate } from "../reports/reportRules";
import { activityLabel, activityLink } from "./activityFormat";

const ICONS = { dataset_uploaded: Upload, analysis_completed: BarChart3, report_generated: FileText };

// Recent activity, newest first. Every row is a real stored event and links to the thing it is about.
export default function ActivityList({ events }) {
  if (events.length === 0) {
    return <EmptyState icon={BarChart3} title="No activity yet" description="Uploads, analyses and generated reports will appear here." />;
  }
  return (
    <ul aria-label="Recent activity" className="divide-y divide-line">
      {events.map((event) => {
        const Icon = ICONS[event.type] ?? BarChart3;
        return (
          <li key={event.id} className="flex items-start gap-3 py-3">
            <span className="mt-0.5 rounded-full bg-primary-soft p-2 text-primary">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <Link to={activityLink(event)} className="wrap-anywhere text-sm font-medium text-ink hover:text-primary">
                {event.description}
              </Link>
              <p className="mt-0.5 text-xs text-muted">
                {activityLabel(event.type)} · <time dateTime={event.timestamp}>{formatReportDate(event.timestamp)}</time>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
