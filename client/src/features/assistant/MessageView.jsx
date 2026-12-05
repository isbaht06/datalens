import { CircleHelp, Info, Sigma, Sparkles, User } from "lucide-react";
import { formatCalculation, formatMessageTime } from "./chatLogic";

// One message of the thread. Assistant messages show exactly what the server returned: the
// answer, the facts it relied on, the calculations DataLens ran, and any limitations.

export function UserBubble({ content, createdAt, pending = false }) {
  return (
    <li className="flex justify-end">
      <div className="max-w-[85%] space-y-1">
        <div className="flex items-start gap-2 rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-sm text-white">
          <p className="whitespace-pre-wrap wrap-anywhere">{content}</p>
          <User size={16} className="mt-0.5 shrink-0 opacity-80" aria-hidden="true" />
        </div>
        <p className="text-right text-xs text-muted">{pending ? "Sending…" : formatMessageTime(createdAt)}</p>
      </div>
    </li>
  );
}

export function AssistantBubble({ message }) {
  const facts = message.groundedFacts ?? [];
  const calculations = message.calculations ?? [];
  const unanswerable = message.answerable === false;

  return (
    <li className="flex justify-start">
      <div className="w-full max-w-[92%] space-y-3 rounded-2xl rounded-tl-sm border border-line bg-surface p-4 shadow-card sm:max-w-[85%]">
        <div className="flex items-center gap-2 text-xs font-semibold text-primary">
          <Sparkles size={14} aria-hidden="true" /> DataLens Assistant
          {unanswerable && (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-warning/20 px-2 py-0.5 text-[11px] font-semibold text-ink">
              <CircleHelp size={12} aria-hidden="true" /> Not answerable from this dataset
            </span>
          )}
        </div>

        <p className="whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere">{message.content}</p>

        {facts.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Facts used</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm wrap-anywhere">
              {facts.map((fact, index) => (
                <li key={index}>{fact}</li>
              ))}
            </ul>
          </div>
        )}

        {calculations.length > 0 && (
          <details className="rounded-lg bg-primary-soft/60 px-3 py-2 text-sm">
            <summary className="flex cursor-pointer items-center gap-2 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Sigma size={14} aria-hidden="true" />
              Calculated by DataLens ({calculations.length})
            </summary>
            <ul className="mt-2 space-y-2">
              {calculations.map((calc, index) => {
                const { title, lines } = formatCalculation(calc);
                return (
                  <li key={index}>
                    <p className="font-medium">{title}</p>
                    {lines.map((line, i) => (
                      <p key={i} className="text-muted wrap-anywhere">
                        {line}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
          </details>
        )}

        {message.limitations && (
          <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="wrap-anywhere">
              <span className="font-semibold">Limitations: </span>
              {message.limitations}
            </span>
          </p>
        )}

        <p className="text-xs text-muted">
          {formatMessageTime(message.createdAt)}
          {message.analysisVersion ? ` · based on analysis v${message.analysisVersion}` : ""}
          {message.model ? ` · ${message.model}` : ""}
        </p>
      </div>
    </li>
  );
}

// Shown while Gemini is answering (a real wait, not a fake typing effect).
export function ThinkingBubble() {
  return (
    <li className="flex justify-start" role="status" aria-live="polite">
      <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-3 text-sm text-muted shadow-card">
        <span className="flex gap-1" aria-hidden="true">
          <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:-0.3s]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:-0.15s]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-primary" />
        </span>
        Analyzing your dataset…
      </div>
    </li>
  );
}
