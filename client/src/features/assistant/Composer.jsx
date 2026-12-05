import { useRef } from "react";
import { Send } from "lucide-react";
import Button from "../../components/ui/Button";
import { MAX_MESSAGE_LENGTH, canSend, enterKeyAction } from "./chatLogic";

// Message box: Enter sends, Shift+Enter adds a new line. While an answer is pending the send
// button is inactive, so the same question cannot be submitted twice.
export default function Composer({ value, onChange, onSubmit, sending, disabled = false }) {
  const textareaRef = useRef(null);
  const ready = canSend(value, sending) && !disabled;
  const tooLong = value.trim().length > MAX_MESSAGE_LENGTH;

  function submit() {
    if (ready) onSubmit(value.trim());
  }

  return (
    <form
      className="border-t border-line bg-surface p-3 sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor="assistant-message" className="sr-only">
        Ask a question about this dataset
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id="assistant-message"
          ref={textareaRef}
          rows={2}
          value={value}
          disabled={disabled}
          placeholder="Ask a question about this dataset…"
          aria-describedby="assistant-message-help"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (enterKeyAction({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing })) {
              event.preventDefault();
              submit();
            }
          }}
          className="max-h-40 min-h-[3.25rem] flex-1 resize-y rounded-xl border border-line bg-app-bg px-3 py-2 text-sm focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
        />
        <Button type="submit" icon={Send} loading={sending} disabled={!ready} className="h-11">
          Send
        </Button>
      </div>
      <p id="assistant-message-help" className="mt-1.5 flex justify-between gap-2 text-xs text-muted">
        <span>Enter to send · Shift+Enter for a new line</span>
        <span className={tooLong ? "font-semibold text-danger" : undefined} aria-live="polite">
          {value.trim().length}/{MAX_MESSAGE_LENGTH}
        </span>
      </p>
    </form>
  );
}
