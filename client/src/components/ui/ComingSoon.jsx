import { Clock } from "lucide-react";
import Card from "./Card";

// Honest placeholder for a screen that is built in a later step.
// It shows what the screen will contain and when, with no fake data or inactive controls.
// Every use of this component must be removed by Day 12 (see PROGRESS.md).
export default function ComingSoon({
  title,
  planned,
  description,
  items = [],
}) {
  return (
    <Card>
      <div className="flex flex-col items-center gap-3 py-6 text-center sm:py-10">
        <div className="rounded-full bg-primary-soft p-4">
          <Clock className="h-8 w-8 text-primary" aria-hidden="true" />
        </div>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
          {planned}
        </span>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && (
          <p className="max-w-md text-sm text-muted">{description}</p>
        )}
        {items.length > 0 && (
          <ul className="mt-1 max-w-md list-disc space-y-1 pl-5 text-left text-sm text-muted">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
