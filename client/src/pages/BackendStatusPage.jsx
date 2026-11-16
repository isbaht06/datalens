import { CheckCircle2, FileSpreadsheet, Server } from 'lucide-react';
import { useAsyncData } from '../hooks/useAsyncData';
import { getHealth, getConfig } from '../services/api';
import LoadingState from '../components/feedback/LoadingState';
import ErrorState from '../components/feedback/ErrorState';

// Shows live data from GET /api/health and GET /api/config. No hardcoded values.
export default function BackendStatusPage() {
  const health = useAsyncData(getHealth);
  const settings = useAsyncData(getConfig);

  const failed = health.status === 'error' ? health : settings.status === 'error' ? settings : null;
  const loading = health.status === 'loading' || settings.status === 'loading';

  const retry = () => {
    health.reload();
    settings.reload();
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4">
      <div className="rounded-card border border-line bg-surface p-8 shadow-card">
        <h1 className="mb-1 text-2xl font-semibold text-primary">DataLens</h1>
        <p className="mb-6 text-sm text-muted">Day 1 – foundation check</p>

        {failed ? (
          <ErrorState title="Backend unavailable" message={failed.error.message} onRetry={retry} />
        ) : loading ? (
          <LoadingState message="Contacting the DataLens server…" />
        ) : (
          <ul className="space-y-4">
            <li className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
              <span className="font-medium">Backend connected</span>
            </li>
            <li className="flex items-center gap-3 text-sm">
              <Server className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>
                {health.data.service} · {health.data.environment} · up {health.data.uptimeSeconds}s
              </span>
            </li>
            <li className="flex items-center gap-3 text-sm">
              <FileSpreadsheet className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>
                Accepts {settings.data.allowedExtensions.join(', ')} up to {settings.data.maxUploadMb} MB
              </span>
            </li>
          </ul>
        )}
      </div>
    </main>
  );
}