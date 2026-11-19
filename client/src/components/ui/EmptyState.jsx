// Friendly "nothing here yet" panel (empty dashboard, no search results, etc.).
// `icon` is a lucide-react component; `action` is an optional button.
export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      {Icon && (
        <div className="rounded-full bg-primary-soft p-4">
          <Icon className="h-8 w-8 text-primary" aria-hidden="true" />
        </div>
      )}
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}