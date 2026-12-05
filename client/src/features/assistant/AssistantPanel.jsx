import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CircleAlert, History, Lightbulb, Sparkles } from "lucide-react";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import { analysisPath } from "../datasets/datasetIdentity";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import Composer from "./Composer";
import ConversationList from "./ConversationList";
import { AssistantBubble, ThinkingBubble, UserBubble } from "./MessageView";
import { describeChatError } from "./chatLogic";
import { useAssistant } from "./useAssistant";

// Questions that only FILL the message box (nothing is sent until the user presses Send).
const STARTER_QUESTIONS = [
  "How many rows and columns does this dataset have?",
  "Which columns have missing values?",
  "Are there any unusual values (outliers)?",
  "What are the most common values in the main category column?",
];

// AI Data Assistant (FR-07, FR-08): saved conversations on the left, the active chat on the right.
// The selected conversation is kept in the URL (?c=<id>), so a refresh returns to the same chat.
export default function AssistantPanel({ datasetId }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [text, setText] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false); // history drawer on small screens
  const [initialId] = useState(() => searchParams.get("c")); // read once: later URL changes are ours

  const onConversationChange = useCallback(
    (id) => setSearchParams(id ? { c: id } : {}, { replace: true }),
    [setSearchParams],
  );
  const { state, open, startNew, send, remove, dismissError, retryBoot } = useAssistant(datasetId, {
    initialConversationId: initialId,
    onConversationChange,
  });

  const endRef = useRef(null);
  const { messages, pending, sending, sendError, opening, openError } = state;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, pending, sendError]);

  async function submit(question) {
    if (await send(question)) setText((current) => (current.trim() === question ? "" : current));
  }

  if (state.boot === "loading") return <LoadingPanel label="Loading conversations…" />;
  if (state.boot === "error") {
    return <ErrorPanel title="Could not load the assistant" error={state.bootError} onRetry={retryBoot} />;
  }

  const isEmpty = messages.length === 0 && !pending && !opening && !openError;
  const sendProblem = sendError ? describeChatError(sendError) : null;

  const history = (
    <ConversationList
      conversations={state.list}
      activeId={state.conversationId}
      busy={sending}
      onOpen={(id) => {
        setHistoryOpen(false);
        open(id);
      }}
      onNew={() => {
        setHistoryOpen(false);
        startNew();
      }}
      onDelete={remove}
    />
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      {/* History: a toggle on small screens, a permanent column on large ones. */}
      <div className="lg:hidden">
        <Button
          variant="secondary"
          icon={History}
          aria-expanded={historyOpen}
          aria-controls="assistant-history-mobile"
          onClick={() => setHistoryOpen((value) => !value)}
        >
          History ({state.list.length})
        </Button>
        {historyOpen && (
          <Card padded={false} id="assistant-history-mobile" className="mt-2 max-h-80 overflow-y-auto">
            {history}
          </Card>
        )}
      </div>
      <Card padded={false} className="hidden max-h-[calc(100vh-12rem)] min-h-[20rem] lg:block" aria-label="Conversation history">
        {history}
      </Card>

      <Card padded={false} className="flex min-h-[28rem] flex-col lg:h-[calc(100vh-12rem)]">
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6" aria-live="polite" aria-busy={sending}>
          {state.deleteError && (
            <ErrorPanel title="Could not delete the conversation" error={state.deleteError} onRetry={dismissError} />
          )}

          {opening && <LoadingPanel label="Opening conversation…" />}
          {openError && (
            <ErrorPanel
              title="Could not open this conversation"
              error={openError}
              onRetry={openError.code === "CONVERSATION_NOT_FOUND" ? startNew : () => open(state.conversationId)}
            />
          )}

          {isEmpty && <Welcome hasHistory={state.list.length > 0} onPick={setText} />}

          {(messages.length > 0 || pending) && (
            <ol className="space-y-4" aria-label="Conversation">
              {messages.map((message) =>
                message.role === "user" ? (
                  <UserBubble key={message.messageId} content={message.content} createdAt={message.createdAt} />
                ) : (
                  <AssistantBubble key={message.messageId} message={message} />
                ),
              )}
              {pending && <UserBubble content={pending} pending />}
              {sending && <ThinkingBubble />}
            </ol>
          )}

          {sendProblem && (
            <div role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-4">
              <div className="flex items-start gap-3">
                <CircleAlert size={20} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <h2 className="text-sm font-semibold">{sendProblem.title}</h2>
                  <p className="text-sm wrap-anywhere">{sendError.message}</p>
                  {sendError.code && <p className="text-xs text-muted">Error code: {sendError.code}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {sendProblem.action === "retry" && (
                  <Button size="sm" loading={sending} onClick={() => send(state.lastQuestion)}>
                    Try again
                  </Button>
                )}
                {sendProblem.action === "analyze" && (
                  <Button size="sm" to={analysisPath(datasetId)}>
                    Run analysis
                  </Button>
                )}
                {sendProblem.action === "new" && (
                  <Button size="sm" onClick={startNew}>
                    Start a new conversation
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={dismissError}>
                  Dismiss
                </Button>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <Composer value={text} onChange={setText} onSubmit={submit} sending={sending} disabled={opening} />
      </Card>
    </div>
  );
}

// Welcome / empty chat: explains what the assistant can do. No fake messages.
function Welcome({ hasHistory, onPick }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-8 text-center">
      <div className="rounded-full bg-primary-soft p-4">
        <Sparkles className="h-8 w-8 text-primary" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold">{hasHistory ? "Start a new conversation" : "Ask questions about your dataset"}</h2>
      <p className="text-sm text-muted">
        Answers come from the verified analysis of this dataset and from calculations DataLens runs on its real rows. If the data cannot
        support an answer, the assistant says so. The dataset must be analyzed first.
      </p>
      <div className="w-full space-y-2 text-left">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
          <Lightbulb size={14} aria-hidden="true" /> Try asking
        </p>
        <ul className="flex flex-wrap gap-2">
          {STARTER_QUESTIONS.map((question) => (
            <li key={question}>
              <button
                type="button"
                onClick={() => onPick(question)}
                className="rounded-full border border-line bg-surface px-3 py-1.5 text-left text-sm hover:bg-primary-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {question}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
