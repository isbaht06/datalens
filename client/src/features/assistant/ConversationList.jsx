import { useState } from "react";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import Button from "../../components/ui/Button";
import { formatMessageTime } from "./chatLogic";

// Saved conversations of this dataset. Deleting asks for a confirmation right in the row.
export default function ConversationList({ conversations, activeId, busy, onOpen, onNew, onDelete }) {
  const [confirmId, setConfirmId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete(id) {
    setDeleting(true);
    const ok = await onDelete(id);
    setDeleting(false);
    if (ok) setConfirmId(null);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <Button icon={Plus} onClick={onNew} disabled={busy} className="w-full">
          New conversation
        </Button>
      </div>

      {conversations.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted">No saved conversations yet. Your questions and answers will appear here.</p>
      ) : (
        <ul aria-label="Saved conversations" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          {conversations.map((item) => {
            const active = item.conversationId === activeId;
            return (
              <li key={item.conversationId} className={`rounded-lg ${active ? "bg-primary-soft" : "hover:bg-app-bg"}`}>
                {confirmId === item.conversationId ? (
                  <div role="group" aria-label={`Delete “${item.title}”?`} className="space-y-2 p-3 text-sm">
                    <p className="font-medium">Delete this conversation and its messages?</p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="danger" loading={deleting} onClick={() => confirmDelete(item.conversationId)}>
                        Delete
                      </Button>
                      <Button size="sm" variant="secondary" disabled={deleting} onClick={() => setConfirmId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      aria-current={active ? "true" : undefined}
                      onClick={() => onOpen(item.conversationId)}
                      className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                    >
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <MessageSquare size={14} className="shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate">{item.title}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {Math.floor(item.messageCount / 2)} question(s) · {formatMessageTime(item.lastMessageAt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Delete conversation “${item.title}”`}
                      onClick={() => setConfirmId(item.conversationId)}
                      className="mt-1.5 rounded-md p-1.5 text-muted hover:bg-danger/10 hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
