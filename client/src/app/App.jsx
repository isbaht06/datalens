// Temporary check page: shows the HUD design tokens. No data, no API calls.
export default function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4">
      <div className="rounded-card border border-line bg-surface p-8 shadow-card">
        <h1 className="text-2xl font-semibold text-primary">DataLens</h1>
        <p className="mt-1 text-sm text-muted">Day 1 – design token check</p>

        <div className="mt-6 flex flex-wrap gap-2 text-sm font-medium">
          <span className="rounded-full bg-primary-soft px-3 py-1 text-primary">
            Primary
          </span>
          <span className="rounded-full bg-success/10 px-3 py-1 text-success">
            Success
          </span>
          <span className="rounded-full bg-warning/15 px-3 py-1 text-ink">
            Warning
          </span>
          <span className="rounded-full bg-danger/10 px-3 py-1 text-danger">
            Error
          </span>
        </div>
      </div>
    </main>
  );
}
